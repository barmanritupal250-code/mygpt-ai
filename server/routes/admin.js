import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { env, getConfigStatus } from '../config/env.js';
import { getFirebaseHealth } from '../config/firebase.js';
import { getAvailableModels } from '../config/models.js';
import {
  getAdminConfig,
  getGlobalUsageAnalytics,
  listAllUsers,
  listErrorLogs,
  saveAdminConfig,
} from '../services/db.js';
import { getDb } from '../config/firebase.js';

const router = Router();

// Strictly protected by server-side Firebase auth + admin claim / ADMIN_EMAILS allowlist
router.use(requireAuth, requireAdmin);

router.get('/overview', async (_req, res) => {
  try {
    const [analytics, users, errorLogs, adminConfig] = await Promise.all([
      getGlobalUsageAnalytics(),
      listAllUsers(100),
      listErrorLogs(50),
      getAdminConfig(),
    ]);
    const status = getConfigStatus();
    const firebaseHealth = getFirebaseHealth();
    const models = getAvailableModels(adminConfig);

    res.json({
      analytics,
      users,
      errorLogs,
      adminConfig: {
        disabledModels: adminConfig?.disabledModels || [],
        defaultChatModel: adminConfig?.defaultChatModel || env.defaultChatModel,
        defaultImageModel: adminConfig?.defaultImageModel || env.defaultImageModel,
        features: {
          webSearch: adminConfig?.features?.webSearch !== false,
          imageGeneration: adminConfig?.features?.imageGeneration !== false,
          documentAssistant: adminConfig?.features?.documentAssistant !== false,
          memories: adminConfig?.features?.memories !== false,
          googleLogin: adminConfig?.features?.googleLogin !== false,
          signupEnabled: adminConfig?.features?.signupEnabled !== false,
        },
        limits: {
          dailyRequestsFree: adminConfig?.limits?.dailyRequestsFree || env.limits.dailyRequestsFree,
          dailyTokensFree: adminConfig?.limits?.dailyTokensFree || env.limits.dailyTokensFree,
          dailyImagesFree: adminConfig?.limits?.dailyImagesFree || env.limits.dailyImagesFree,
          dailyRequestsPro: adminConfig?.limits?.dailyRequestsPro || env.limits.dailyRequestsPro,
          dailyTokensPro: adminConfig?.limits?.dailyTokensPro || env.limits.dailyTokensPro,
          dailyImagesPro: adminConfig?.limits?.dailyImagesPro || env.limits.dailyImagesPro,
          maxFileSizeMb: adminConfig?.limits?.maxFileSizeMb || env.limits.maxFileSizeMb,
        },
      },
      models,
      systemHealth: {
        status: 'healthy',
        uptimeSec: Math.round(process.uptime()),
        nodeVersion: process.version,
        memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        providers: {
          gemini: status.geminiConfigured,
          openai: status.openaiConfigured,
          externalSearch: status.externalSearchConfigured,
        },
        firebase: firebaseHealth,
        missingEnv: status.missing,
      },
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to load admin dashboard.' });
  }
});

router.put('/config', async (req, res) => {
  const schema = z.object({
    disabledModels: z.array(z.string().max(100)).optional(),
    defaultChatModel: z.string().max(100).optional(),
    defaultImageModel: z.string().max(100).optional(),
    features: z
      .object({
        webSearch: z.boolean().optional(),
        imageGeneration: z.boolean().optional(),
        documentAssistant: z.boolean().optional(),
        memories: z.boolean().optional(),
        googleLogin: z.boolean().optional(),
        signupEnabled: z.boolean().optional(),
      })
      .optional(),
    limits: z
      .object({
        dailyRequestsFree: z.number().int().min(1).max(100000).optional(),
        dailyTokensFree: z.number().int().min(1000).max(50000000).optional(),
        dailyImagesFree: z.number().int().min(1).max(10000).optional(),
        dailyRequestsPro: z.number().int().min(1).max(100000).optional(),
        dailyTokensPro: z.number().int().min(1000).max(100000000).optional(),
        dailyImagesPro: z.number().int().min(1).max(10000).optional(),
        maxFileSizeMb: z.number().int().min(1).max(50).optional(),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid admin configuration payload.' });

  try {
    const saved = await saveAdminConfig(parsed.data, req.user.uid);
    res.json({ adminConfig: saved });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to save admin config.' });
  }
});

router.patch('/users/:userId', async (req, res) => {
  const schema = z.object({
    plan: z.enum(['free', 'pro']).optional(),
    disabled: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid user update.' });

  try {
    const db = getDb();
    if (!db) return res.status(503).json({ error: 'Database not configured.' });
    const updates = {
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    await db.collection('users').doc(req.params.userId).set(updates, { merge: true });
    res.json({ updated: true, userId: req.params.userId, updates });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to update user.' });
  }
});

export default router;
