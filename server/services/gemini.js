import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import { getPersonalityById, IMAGE_STYLES } from '../config/models.js';

let geminiClient = null;

function getClient() {
  if (!env.geminiApiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add it to your .env file to enable real AI responses.'
    );
    err.status = 503;
    err.code = 'GEMINI_NOT_CONFIGURED';
    throw err;
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: env.geminiApiKey,
      httpOptions: {
        apiVersion: env.geminiApiVersion || 'v1beta',
        timeout: 180_000,
      },
    });
  }
  return geminiClient;
}

export function buildSystemInstruction({
  personalityId = 'normal',
  customInstructions = '',
  language = 'auto',
  memories = [],
  responseStyle = 'balanced',
  webSearchContext = '',
  webSearchEnabled = false,
}) {
  const preset = getPersonalityById(personalityId);
  const langMap = {
    auto: 'Language: Automatically detect the exact language or mix (e.g., English, Hindi, Hinglish, Assamese, Bengali, Tamil, Telugu, Marathi, Gujarati, Spanish, French, Arabic, Japanese, etc.) used by the user and reply naturally in that same language.',
    en: 'Primary language preference: English. However, if the user writes in another language (Hindi, Hinglish, Assamese, Bengali, etc.), match the user language naturally.',
    hi: 'Primary language preference: Hindi (हिन्दी). Respond in natural, fluent Hindi (Devanagari script) unless the user asks for another language.',
    as: 'Primary language preference: Assamese (অসমীয়া). Respond in natural, fluent Assamese (অসমীয়া script) unless the user asks for another language.',
    bn: 'Primary language preference: Bengali (বাংলা). Respond in natural, fluent Bengali unless the user asks for another language.',
    ta: 'Primary language preference: Tamil (தமிழ்). Respond naturally in Tamil unless requested otherwise.',
    te: 'Primary language preference: Telugu (తెలుగు). Respond naturally in Telugu unless requested otherwise.',
    mr: 'Primary language preference: Marathi (मराठी). Respond naturally in Marathi unless requested otherwise.',
    gu: 'Primary language preference: Gujarati (ગુજરાતી). Respond naturally in Gujarati unless requested otherwise.',
    kn: 'Primary language preference: Kannada (ಕನ್ನಡ). Respond naturally in Kannada unless requested otherwise.',
    ml: 'Primary language preference: Malayalam (മലയാളം). Respond naturally in Malayalam unless requested otherwise.',
    pa: 'Primary language preference: Punjabi (ਪੰਜਾਬੀ). Respond naturally in Punjabi unless requested otherwise.',
    ur: 'Primary language preference: Urdu (اردو). Respond naturally in Urdu unless requested otherwise.',
  };

  const langInstruction =
    langMap[language] ||
    `Primary language preference: ${language}. Respond fluently and naturally in that language, matching the user if they switch languages.`;

  const styleMap = {
    concise: 'Keep responses concise, direct, and easy to scan.',
    balanced: 'Balance clarity, helpful depth, and readability.',
    detailed: 'Provide thorough, comprehensive explanations with examples and structured sections.',
  };

  const parts = [
    preset.systemInstruction,
    langInstruction,
    styleMap[responseStyle] || styleMap.balanced,
    'Always use clean Markdown formatting and fenced code blocks with language identifiers when writing code.',
    `Current UTC date: ${new Date().toISOString().slice(0, 10)}.`,
  ];

  if (customInstructions && customInstructions.trim()) {
    parts.push(`User custom instructions (follow unless unsafe):\n${customInstructions.trim().slice(0, 2000)}`);
  }

  if (memories.length > 0) {
    const memLines = memories
      .filter((m) => m.approved !== false && m.content)
      .slice(0, 20)
      .map((m) => `- ${m.content}`);
    if (memLines.length > 0) {
      parts.push(`User-approved persistent memories (personalize subtly when relevant):\n${memLines.join('\n')}`);
    }
  }

  if (webSearchEnabled) {
    parts.push(
      'Web search is enabled for this turn. Clearly distinguish verified information obtained from live web search results from your general model knowledge, and include inline citations when referencing web facts.'
    );
  }

  if (webSearchContext) {
    parts.push(`Live external web search results:\n${webSearchContext}`);
  }

  return parts.join('\n\n');
}

function buildConversationTranscript(historyMessages, latestInputParts) {
  // We pass full multi-turn context directly so editing, regenerating, and switching models always stay coherent.
  const recent = historyMessages.slice(-20);
  const items = [];

  if (recent.length > 0) {
    const lines = recent.map((m) => {
      const label = m.role === 'assistant' ? 'ASSISTANT' : 'USER';
      return `[${label}]: ${m.content}`;
    });
    items.push({
      type: 'text',
      text: `Previous conversation context:\n${lines.join('\n\n')}\n\n---\nNow respond to the latest user message below:`,
    });
  }

  for (const part of latestInputParts) {
    items.push(part);
  }
  return items;
}

export async function* streamGeminiChat({
  model,
  systemInstruction,
  historyMessages = [],
  userText = '',
  attachments = [],
  enableGoogleSearch = false,
  temperature = 0.7,
  signal,
}) {
  const ai = getClient();
  const inputParts = [];

  for (const att of attachments) {
    if (att.kind === 'image' && att.base64Data && att.mimeType) {
      inputParts.push({
        type: 'image',
        data: att.base64Data,
        mime_type: att.mimeType,
      });
    } else if (att.kind === 'pdf' && att.base64Data) {
      inputParts.push({
        type: 'document',
        data: att.base64Data,
        mime_type: 'application/pdf',
      });
    } else if (att.kind === 'text' && att.textContent) {
      inputParts.push({
        type: 'text',
        text: `Attached document (${att.name || 'document'}):\n"""\n${att.textContent.slice(0, 60000)}\n"""`,
      });
    }
  }

  if (userText && userText.trim()) {
    inputParts.push({ type: 'text', text: userText.trim() });
  } else if (attachments.length > 0) {
    inputParts.push({ type: 'text', text: 'Analyze the attached file(s) and explain clearly.' });
  }

  const fullInput = buildConversationTranscript(historyMessages, inputParts);
  const request = {
    model: model || env.defaultChatModel,
    input: fullInput,
    system_instruction: systemInstruction,
    generation_config: {
      temperature: Math.min(2, Math.max(0, Number(temperature) || 0.7)),
    },
    stream: true,
    store: false,
  };

  if (enableGoogleSearch) {
    request.tools = [{ type: 'google_search' }];
  }

  const stream = await ai.interactions.create(request, signal ? { signal } : undefined);

  const citations = [];
  const seenUrls = new Set();
  const searchQueries = [];
  let totalTokens = 0;
  let interactionId = '';

  const addCitation = (c) => {
    if (!c?.url || seenUrls.has(c.url)) return;
    seenUrls.add(c.url);
    citations.push({
      url: c.url,
      title: c.title || (() => {
        try { return new URL(c.url).hostname; } catch { return c.url; }
      })(),
      snippet: c.snippet || '',
    });
  };

  for await (const event of stream) {
    if (signal?.aborted) break;

    if (event.event_type === 'interaction.created') {
      interactionId = event.interaction?.id || '';
    } else if (event.event_type === 'step.delta') {
      const d = event.delta;
      if (!d) continue;
      if (d.type === 'text' && d.text) {
        yield { type: 'text', text: d.text };
      } else if (d.type === 'google_search_call' && Array.isArray(d.arguments?.queries)) {
        d.arguments.queries.forEach((q) => searchQueries.push(q));
        yield { type: 'search_status', queries: d.arguments.queries };
      } else if (d.type === 'google_search_result' && Array.isArray(d.result)) {
        for (const r of d.result) {
          if (r.url) addCitation({ url: r.url, title: r.title });
        }
      }
    } else if (event.event_type === 'step.stop' && event.step) {
      const st = event.step;
      if (Array.isArray(st.content)) {
        for (const item of st.content) {
          if (Array.isArray(item.annotations)) {
            for (const ann of item.annotations) {
              if (ann.type === 'url_citation' && ann.url) {
                addCitation({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    } else if (event.event_type === 'interaction.completed') {
      const ix = event.interaction;
      interactionId = ix?.id || interactionId;
      totalTokens = Number(ix?.usage?.total_tokens || 0);
      if (Array.isArray(ix?.steps)) {
        for (const st of ix.steps) {
          if (Array.isArray(st.content)) {
            for (const item of st.content) {
              if (Array.isArray(item.annotations)) {
                for (const ann of item.annotations) {
                  if (ann.type === 'url_citation' && ann.url) {
                    addCitation({ url: ann.url, title: ann.title });
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  yield {
    type: 'done',
    interactionId,
    totalTokens,
    citations,
    searchQueries,
  };
}

export async function* streamOpenAICompatChat({
  model,
  systemInstruction,
  historyMessages = [],
  userText = '',
  temperature = 0.7,
  signal,
}) {
  if (!env.openaiApiKey) {
    const err = new Error('OPENAI_API_KEY is not configured on the server.');
    err.status = 503;
    err.code = 'OPENAI_NOT_CONFIGURED';
    throw err;
  }

  const messages = [{ role: 'system', content: systemInstruction }];
  for (const m of historyMessages.slice(-20)) {
    messages.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content });
  }
  messages.push({ role: 'user', content: userText });

  const resp = await fetch(`${env.openaiBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.openaiApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: model || 'gpt-4o-mini',
      messages,
      temperature: Number(temperature) || 0.7,
      stream: true,
    }),
    signal,
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const err = new Error(`OpenAI provider error (${resp.status}): ${errText.slice(0, 200)}`);
    err.status = resp.status >= 400 && resp.status < 500 ? resp.status : 502;
    throw err;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let charCount = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === '[DONE]') continue;
      try {
        const json = JSON.parse(payload);
        const delta = json.choices?.[0]?.delta?.content;
        if (delta) {
          charCount += delta.length;
          yield { type: 'text', text: delta };
        }
      } catch {
        // Ignore malformed SSE chunk
      }
    }
  }

  yield {
    type: 'done',
    interactionId: '',
    totalTokens: Math.ceil((userText.length + charCount) / 4),
    citations: [],
    searchQueries: [],
  };
}

export async function generateChatTitle(userPrompt) {
  if (!env.geminiApiKey) {
    return String(userPrompt || 'New Chat').trim().slice(0, 48) || 'New Chat';
  }
  try {
    const ai = getClient();
    const res = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: `Generate a concise 3 to 6 word title (no quotes, no punctuation at end) for a conversation starting with:\n"${String(userPrompt).slice(0, 400)}"`,
      store: false,
    });
    const title = (res.output_text || '').trim().replace(/^["']|["']$/g, '').slice(0, 60);
    return title || 'New Chat';
  } catch {
    return String(userPrompt || 'New Chat').trim().slice(0, 48) || 'New Chat';
  }
}

export async function generateImageWithGemini({
  prompt,
  style = 'none',
  aspectRatio = '1:1',
  model,
  imageSize = '1K',
}) {
  const ai = getClient();
  const stylePreset = IMAGE_STYLES.find((s) => s.id === style);
  const fullPrompt = stylePreset?.promptSuffix ? `${prompt.trim()}. Style: ${stylePreset.promptSuffix}` : prompt.trim();
  const chosenModel = model || env.defaultImageModel;

  const response = await ai.interactions.create({
    model: chosenModel,
    input: fullPrompt,
    response_modalities: ['text', 'image'],
    response_format: {
      type: 'image',
      aspect_ratio: aspectRatio || '1:1',
      image_size: imageSize || '1K',
      mime_type: 'image/png',
    },
    store: false,
  });

  if (!response.output_image?.data) {
    const err = new Error('The image model did not return an image. Try adjusting your prompt or switching models.');
    err.status = 502;
    throw err;
  }

  return {
    base64Data: response.output_image.data,
    mimeType: response.output_image.mime_type || 'image/png',
    caption: response.output_text || '',
    model: chosenModel,
    totalTokens: Number(response.usage?.total_tokens || 0),
  };
}

export async function transcribeAudioWithGemini({ base64Data, mimeType, languageHint }) {
  const ai = getClient();
  const transcriptionConfig = {
    mode: 'smart',
  };
  if (languageHint) {
    transcriptionConfig.language_codes = [languageHint];
  }
  const interaction = await ai.interactions.create({
    model: env.defaultTranscribeModel,
    input: [
      {
        type: 'audio',
        data: base64Data,
        mime_type: mimeType || 'audio/webm',
      },
    ],
    generation_config: {
      transcription_config: transcriptionConfig,
    },
    store: false,
  });
  return {
    text: (interaction.output_text || '').trim(),
    totalTokens: Number(interaction.usage?.total_tokens || 0),
  };
}

export async function synthesizeSpeechWithGemini({ text, voiceName = 'Fola' }) {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: env.defaultTtsModel,
    input: [
      {
        type: 'text',
        text: String(text).slice(0, 3500),
        annotations: [{ type: 'speech_metadata', voice: voiceName }],
      },
    ],
    response_modalities: ['audio'],
    store: false,
  });
  if (!interaction.output_audio?.data) {
    const err = new Error('Text-to-speech did not return audio data.');
    err.status = 502;
    throw err;
  }
  return {
    base64Data: interaction.output_audio.data,
    mimeType: interaction.output_audio.mime_type || 'audio/wav',
  };
}
