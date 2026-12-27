import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { ASPECT_RATIOS, IMAGE_STYLES } from '../config/models.js';
import { generateImageWithGemini } from '../services/gemini.js';
import {
  deleteGeneratedImage,
  incrementUsage,
  listGeneratedImages,
  logServerError,
  saveGeneratedImage,
} from '../services/db.js';
import { checkQuota } from '../services/usage.js';

const router = Router();

const genSchema = z.object({
  prompt: z.string().min(3).max(2000),
  style: z.string().max(60).optional(),
  aspectRatio: z.string().max(10).optional(),
  model: z.string().max(100).optional(),
  imageSize: z.enum(['1K', '2K', '4K']).optional(),
});

router.get('/', requireAuth, async (req, res) => {
  try {
    const images = await listGeneratedImages(req.user.uid);
    res.json({ images, styles: IMAGE_STYLES, aspectRatios: ASPECT_RATIOS });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to load image history.' });
  }
});

router.post('/generate', requireAuth, aiLimiter, async (req, res) => {
  const parsed = genSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide a valid prompt (3–2000 characters).' });
  }

  const userId = req.user.uid;
  const quota = await checkQuota(userId, 'image').catch((e) => ({ allowed: false, reason: e.message }));
  if (!quota.allowed) {
    return res.status(429).json({ error: quota.reason, code: 'QUOTA_EXCEEDED', usage: quota.usage, limits: quota.limits });
  }

  try {
    const ratio = ASPECT_RATIOS.includes(parsed.data.aspectRatio) ? parsed.data.aspectRatio : '1:1';
    const result = await generateImageWithGemini({
      prompt: parsed.data.prompt,
      style: parsed.data.style || 'none',
      aspectRatio: ratio,
      model: parsed.data.model,
      imageSize: parsed.data.imageSize || '1K',
    });

    const saved = await saveGeneratedImage(userId, {
      prompt: parsed.data.prompt,
      style: parsed.data.style || 'none',
      aspectRatio: ratio,
      model: result.model,
      mimeType: result.mimeType,
      base64Data: result.base64Data,
    }).catch(() => ({
      imageId: `tmp_${Date.now()}`,
      prompt: parsed.data.prompt,
      style: parsed.data.style || 'none',
      aspectRatio: ratio,
      model: result.model,
      mimeType: result.mimeType,
      createdAt: new Date().toISOString(),
      dataUrl: `data:${result.mimeType};base64,${result.base64Data}`,
    }));

    const usage = await incrementUsage(userId, {
      images: 1,
      tokens: result.totalTokens || 1000,
    }).catch(() => null);

    res.status(201).json({
      image: {
        ...saved,
        dataUrl: saved.dataUrl || `data:${result.mimeType};base64,${result.base64Data}`,
        caption: result.caption,
      },
      usage,
    });
  } catch (err) {
    await logServerError({ route: '/api/images/generate', message: err.message, code: err.code, userId });
    res.status(err.status || 500).json({ error: err.message || 'Image generation failed.', code: err.code });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const ok = await deleteGeneratedImage(req.params.id, req.user.uid);
    if (!ok) return res.status(404).json({ error: 'Image not found.' });
    res.json({ deleted: true });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to delete image.' });
  }
});

export default router;
