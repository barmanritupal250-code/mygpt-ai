import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import {
  getUserProfile,
  getUserSettings,
  getUserUsageStats,
  saveUserSettings,
  updateUserProfile,
} from '../services/db.js';
import { getUserLimits } from '../services/usage.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const [settings, profile, usage, limits] = await Promise.all([
      getUserSettings(req.user.uid),
      getUserProfile(req.user.uid),
      getUserUsageStats(req.user.uid),
      getUserLimits(req.user.uid),
    ]);
    res.json({ settings, profile, usage, limits });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to load settings.' });
  }
});

router.put('/', requireAuth, async (req, res) => {
  const schema = z.object({
    theme: z.enum(['light', 'dark', 'system']).optional(),
    accent: z.enum(['cosmic', 'cyan', 'emerald', 'sunset', 'rose']).optional(),
    language: z.string().regex(/^[a-zA-Z0-9-]{2,20}$/).optional(),
    voiceSettings: z
      .object({
        voiceURI: z.string().max(200).optional(),
        voiceName: z.string().max(60).optional(),
        gender: z.enum(['any', 'male', 'female']).optional(),
        lang: z.string().max(20).optional(),
        rate: z.number().min(0.5).max(2).optional(),
        pitch: z.number().min(0.5).max(2).optional(),
        autoPlay: z.boolean().optional(),
        useServerTts: z.boolean().optional(),
        continuousMode: z.boolean().optional(),
      })
      .optional(),
    aiPreferences: z
      .object({
        defaultModel: z.string().max(100).optional(),
        defaultPersonality: z.string().max(60).optional(),
        customInstructions: z.string().max(2000).optional(),
        creativity: z.number().min(0).max(2).optional(),
        responseStyle: z.enum(['concise', 'balanced', 'detailed']).optional(),
        webSearchDefault: z.boolean().optional(),
      })
      .optional(),
    notifications: z.boolean().optional(),
    saveHistory: z.boolean().optional(),
    memoryEnabled: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid settings payload.' });

  try {
    const settings = await saveUserSettings(req.user.uid, parsed.data);
    res.json({ settings });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to save settings.' });
  }
});

router.patch('/profile', requireAuth, async (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(120).optional(),
    profilePicture: z.string().max(2048).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid profile update.' });

  try {
    const profile = await updateUserProfile(req.user.uid, parsed.data);
    res.json({ profile });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to update profile.' });
  }
});

router.get('/usage', requireAuth, async (req, res) => {
  try {
    const [usage, limits] = await Promise.all([
      getUserUsageStats(req.user.uid),
      getUserLimits(req.user.uid),
    ]);
    res.json({ usage, limits });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to load usage statistics.' });
  }
});

export default router;
