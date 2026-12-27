import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { getAvailableModels } from '../config/models.js';
import {
  addMessage,
  createConversation,
  deleteMessagesAfter,
  getAdminConfig,
  getConversation,
  getUserSettings,
  incrementUsage,
  listMemories,
  listMessages,
  logServerError,
  updateConversation,
  updateMessageContent,
} from '../services/db.js';
import {
  buildSystemInstruction,
  generateChatTitle,
  streamGeminiChat,
  streamOpenAICompatChat,
} from '../services/gemini.js';
import { formatSearchContext, runExternalWebSearch } from '../services/search.js';
import { checkQuota } from '../services/usage.js';

const router = Router();

const attachmentSchema = z.object({
  kind: z.enum(['image', 'pdf', 'text']),
  name: z.string().max(150).optional(),
  mimeType: z.string().max(120).optional(),
  base64Data: z.string().max(12 * 1024 * 1024).optional(),
  textContent: z.string().max(120000).optional(),
  size: z.number().nonnegative().optional(),
});

const streamSchema = z.object({
  conversationId: z.string().max(128).optional().nullable(),
  message: z.string().max(32000).default(''),
  model: z.string().max(100).optional(),
  personality: z.string().max(60).optional(),
  customInstructions: z.string().max(2000).optional(),
  language: z.string().regex(/^[a-zA-Z0-9-]{2,20}$/).optional(),
  webSearch: z.boolean().optional(),
  attachments: z.array(attachmentSchema).max(5).optional(),
  regenerateFromMessageId: z.string().max(128).optional(),
  editMessageId: z.string().max(128).optional(),
});

function writeSse(res, event, data) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

router.post('/stream', requireAuth, aiLimiter, async (req, res) => {
  const parsed = streamSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid chat request payload.', details: parsed.error.flatten() });
  }

  const input = parsed.data;
  const userId = req.user.uid;
  const userText = (input.message || '').trim();
  const attachments = input.attachments || [];

  if (!userText && attachments.length === 0 && !input.regenerateFromMessageId) {
    return res.status(400).json({ error: 'Please enter a message or attach a file.' });
  }

  const quota = await checkQuota(userId, 'chat').catch((e) => ({ allowed: false, reason: e.message }));
  if (!quota.allowed) {
    return res.status(429).json({ error: quota.reason, code: 'QUOTA_EXCEEDED', usage: quota.usage, limits: quota.limits });
  }

  const [settings, adminCfg] = await Promise.all([
    getUserSettings(userId).catch(() => null),
    getAdminConfig().catch(() => null),
  ]);

  const models = getAvailableModels(adminCfg);
  const requestedModelId = input.model || settings?.aiPreferences?.defaultModel || 'gemini-helium';
  const selectedModel =
    models.find((m) => m.id === requestedModelId && m.type === 'chat') ||
    models.find((m) => m.type === 'chat' && m.available) ||
    models.find((m) => m.type === 'chat');

  if (!selectedModel || !selectedModel.available) {
    return res.status(503).json({
      error: selectedModel?.unavailableReason || 'No AI model is currently configured on the server.',
      code: 'MODEL_UNAVAILABLE',
    });
  }

  const personalityId = input.personality || settings?.aiPreferences?.defaultPersonality || 'normal';
  const language = input.language || settings?.language || 'en';
  const customInstructions =
    typeof input.customInstructions === 'string'
      ? input.customInstructions
      : settings?.aiPreferences?.customInstructions || '';
  const responseStyle = settings?.aiPreferences?.responseStyle || 'balanced';
  const temperature = Number(settings?.aiPreferences?.creativity ?? 0.7);
  const saveHistory = settings?.saveHistory !== false;
  const memoryEnabled = settings?.memoryEnabled !== false;
  const enableWebSearch = Boolean(input.webSearch);

  // Set up SSE headers
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    let conversation = null;
    if (input.conversationId) {
      conversation = await getConversation(input.conversationId, userId);
    }
    const isNewConv = !conversation;
    if (!conversation && saveHistory) {
      conversation = await createConversation(userId, {
        title: userText.slice(0, 60) || attachments[0]?.name || 'New Chat',
        model: selectedModel.id,
        personality: personalityId,
      });
    }

    let historyMessages = [];
    if (conversation) {
      historyMessages = (await listMessages(conversation.conversationId, userId)) || [];
    }

    let effectiveUserText = userText;
    // Handle edit previous prompt
    if (input.editMessageId && conversation) {
      const targetIdx = historyMessages.findIndex((m) => m.messageId === input.editMessageId);
      if (targetIdx !== -1) {
        const target = historyMessages[targetIdx];
        await updateMessageContent(target.messageId, userId, userText);
        await deleteMessagesAfter(conversation.conversationId, userId, target.timestamp, false);
        historyMessages = historyMessages.slice(0, targetIdx);
        effectiveUserText = userText;
      }
    } else if (input.regenerateFromMessageId && conversation) {
      const targetIdx = historyMessages.findIndex((m) => m.messageId === input.regenerateFromMessageId);
      if (targetIdx !== -1) {
        const target = historyMessages[targetIdx];
        if (target.role === 'assistant' && targetIdx > 0) {
          const prevUser = historyMessages[targetIdx - 1];
          effectiveUserText = prevUser.content;
          await deleteMessagesAfter(conversation.conversationId, userId, target.timestamp, true);
          historyMessages = historyMessages.slice(0, targetIdx - 1);
        } else if (target.role === 'user') {
          effectiveUserText = target.content;
          await deleteMessagesAfter(conversation.conversationId, userId, target.timestamp, false);
          historyMessages = historyMessages.slice(0, targetIdx);
        }
      }
    } else if (conversation && saveHistory) {
      const safeAttachmentMeta = attachments.map((a) => ({
        kind: a.kind,
        name: a.name || 'attachment',
        mimeType: a.mimeType || '',
        size: a.size || 0,
      }));
      await addMessage(conversation.conversationId, userId, {
        role: 'user',
        content: effectiveUserText || `[Attached ${safeAttachmentMeta.map((a) => a.name).join(', ')}]`,
        attachments: safeAttachmentMeta,
      });
    }

    if (conversation) {
      writeSse(res, 'conversation', {
        conversationId: conversation.conversationId,
        title: conversation.title,
        isNew: isNewConv,
      });
    }

    // Load user-approved memories
    const memories = memoryEnabled ? await listMemories(userId).catch(() => []) : [];

    // Optional external web search fallback (when configured)
    let externalCitations = [];
    let webSearchContext = '';
    if (enableWebSearch && selectedModel.provider !== 'google') {
      writeSse(res, 'search', { status: 'searching', queries: [effectiveUserText.slice(0, 80)] });
      const ext = await runExternalWebSearch(effectiveUserText, 5).catch(() => ({ results: [] }));
      externalCitations = ext.results || [];
      webSearchContext = formatSearchContext(externalCitations);
    } else if (enableWebSearch) {
      writeSse(res, 'search', { status: 'searching', queries: [effectiveUserText.slice(0, 80)] });
    }

    const systemInstruction = buildSystemInstruction({
      personalityId,
      customInstructions,
      language,
      memories,
      responseStyle,
      webSearchContext,
      webSearchEnabled: enableWebSearch,
    });

    const generator =
      selectedModel.provider === 'openai'
        ? streamOpenAICompatChat({
            model: selectedModel.id,
            systemInstruction,
            historyMessages,
            userText: effectiveUserText,
            temperature,
            signal: abortController.signal,
          })
        : streamGeminiChat({
            model: selectedModel.id,
            systemInstruction,
            historyMessages,
            userText: effectiveUserText,
            attachments,
            enableGoogleSearch: enableWebSearch,
            temperature,
            signal: abortController.signal,
          });

    let fullAnswer = '';
    let finalMeta = { interactionId: '', totalTokens: 0, citations: [], searchQueries: [] };

    for await (const chunk of generator) {
      if (abortController.signal.aborted) break;
      if (chunk.type === 'text') {
        fullAnswer += chunk.text;
        writeSse(res, 'delta', { text: chunk.text });
      } else if (chunk.type === 'search_status') {
        writeSse(res, 'search', { status: 'searching', queries: chunk.queries });
      } else if (chunk.type === 'done') {
        finalMeta = chunk;
      }
    }

    const mergedCitations = [...externalCitations, ...(finalMeta.citations || [])];
    const estimatedTokens =
      finalMeta.totalTokens > 0
        ? finalMeta.totalTokens
        : Math.max(10, Math.ceil((effectiveUserText.length + fullAnswer.length + systemInstruction.length / 2) / 4));

    let savedAssistantMsg = null;
    if (conversation && saveHistory && fullAnswer.trim()) {
      savedAssistantMsg = await addMessage(conversation.conversationId, userId, {
        role: 'assistant',
        content: fullAnswer,
        citations: mergedCitations,
        model: selectedModel.id,
        interactionId: finalMeta.interactionId,
        webSearchUsed: enableWebSearch,
      });

      if (isNewConv && effectiveUserText) {
        const smartTitle = await generateChatTitle(effectiveUserText);
        await updateConversation(conversation.conversationId, userId, {
          title: smartTitle,
          model: selectedModel.id,
          personality: personalityId,
        });
        writeSse(res, 'title', { conversationId: conversation.conversationId, title: smartTitle });
      }
    }

    const updatedUsage = await incrementUsage(userId, {
      requests: 1,
      tokens: estimatedTokens,
    }).catch(() => null);

    writeSse(res, 'done', {
      messageId: savedAssistantMsg?.messageId || null,
      conversationId: conversation?.conversationId || null,
      model: selectedModel.id,
      citations: mergedCitations,
      webSearchUsed: enableWebSearch,
      searchQueries: finalMeta.searchQueries || [],
      tokens: estimatedTokens,
      usage: updatedUsage,
      aborted: abortController.signal.aborted,
    });
    res.end();
  } catch (err) {
    if (abortController.signal.aborted) {
      res.end();
      return;
    }
    await logServerError({
      route: '/api/chat/stream',
      message: err.message,
      code: err.code || 'CHAT_ERROR',
      userId,
    });
    writeSse(res, 'error', {
      error: err.message || 'An error occurred while generating the AI response.',
      code: err.code || 'CHAT_ERROR',
    });
    res.end();
  }
});

export default router;
