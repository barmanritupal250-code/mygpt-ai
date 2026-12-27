import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import {
  clearAllMemories,
  createMemory,
  deleteMemory,
  listMemories,
  updateMemory,
} from '../services/db.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const memories = await listMemories(req.user.uid);
    res.json({ memories });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to load memories.' });
  }
});

router.post('/', requireAuth, async (req, res) => {
  const schema = z.object({
    content: z.string().min(2).max(2000),
    category: z.enum(['preference', 'fact', 'goal', 'style', 'work', 'learning']).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Memory content must be 2–2000 characters.' });

  try {
    const memory = await createMemory(req.user.uid, parsed.data.content, parsed.data.category || 'preference');
    res.status(201).json({ memory });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to save memory.' });
  }
});

router.patch('/:id', requireAuth, async (req, res) => {
  const schema = z.object({
    content: z.string().min(2).max(2000).optional(),
    category: z.string().max(60).optional(),
    approved: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid memory update.' });

  try {
    const memory = await updateMemory(req.params.id, req.user.uid, parsed.data);
    if (!memory) return res.status(404).json({ error: 'Memory not found.' });
    res.json({ memory });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to update memory.' });
  }
});

router.delete('/all/clear', requireAuth, async (req, res) => {
  try {
    const count = await clearAllMemories(req.user.uid);
    res.json({ cleared: true, count });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to clear memories.' });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const ok = await deleteMemory(req.params.id, req.user.uid);
    if (!ok) return res.status(404).json({ error: 'Memory not found.' });
    res.json({ deleted: true });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to delete memory.' });
  }
});

export default router;
