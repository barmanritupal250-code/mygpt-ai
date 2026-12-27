import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import {
  clearUserChatHistory,
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  listMessages,
  updateConversation,
} from '../services/db.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const archived = req.query.archived === 'true';
    const search = String(req.query.search || '').trim();
    const folder = String(req.query.folder || '').trim();
    const conversations = await listConversations(req.user.uid, { archived, search, folder });
    res.json({ conversations });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to load conversations.' });
  }
});

router.post('/', requireAuth, async (req, res) => {
  const schema = z.object({
    title: z.string().max(200).optional(),
    folder: z.string().max(60).optional(),
    model: z.string().max(100).optional(),
    personality: z.string().max(60).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid conversation data.' });

  try {
    const conversation = await createConversation(req.user.uid, parsed.data);
    res.status(201).json({ conversation });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to create conversation.' });
  }
});

router.get('/:id', requireAuth, async (req, res) => {
  try {
    const conversation = await getConversation(req.params.id, req.user.uid);
    if (!conversation) return res.status(404).json({ error: 'Conversation not found.' });
    const messages = await listMessages(req.params.id, req.user.uid);
    res.json({ conversation, messages: messages || [] });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to load conversation.' });
  }
});

router.patch('/:id', requireAuth, async (req, res) => {
  const schema = z.object({
    title: z.string().min(1).max(200).optional(),
    folder: z.string().max(60).optional(),
    archived: z.boolean().optional(),
    pinned: z.boolean().optional(),
    model: z.string().max(100).optional(),
    personality: z.string().max(60).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid update payload.' });

  try {
    const updated = await updateConversation(req.params.id, req.user.uid, parsed.data);
    if (!updated) return res.status(404).json({ error: 'Conversation not found.' });
    res.json({ conversation: updated });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to update conversation.' });
  }
});

router.delete('/all/clear', requireAuth, async (req, res) => {
  try {
    await clearUserChatHistory(req.user.uid);
    res.json({ cleared: true });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to clear chat history.' });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const ok = await deleteConversation(req.params.id, req.user.uid);
    if (!ok) return res.status(404).json({ error: 'Conversation not found.' });
    res.json({ deleted: true });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to delete conversation.' });
  }
});

export default router;
