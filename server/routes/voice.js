import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { audioUpload, handleUploadError } from '../middleware/upload.js';
import { synthesizeSpeechWithGemini, transcribeAudioWithGemini } from '../services/gemini.js';
import { logServerError } from '../services/db.js';

const router = Router();

router.post('/transcribe', requireAuth, aiLimiter, audioUpload.single('audio'), handleUploadError, async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No audio recording provided.' });
  try {
    const result = await transcribeAudioWithGemini({
      base64Data: req.file.buffer.toString('base64'),
      mimeType: req.file.mimetype,
      languageHint: req.body?.language || undefined,
    });
    res.json({ text: result.text });
  } catch (err) {
    await logServerError({ route: '/api/voice/transcribe', message: err.message, code: err.code, userId: req.user?.uid });
    res.status(err.status || 500).json({ error: err.message || 'Audio transcription failed.' });
  }
});

router.post('/tts', requireAuth, aiLimiter, async (req, res) => {
  const schema = z.object({
    text: z.string().min(1).max(3500),
    voiceName: z.string().max(60).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Please provide text to synthesize.' });

  try {
    const audio = await synthesizeSpeechWithGemini(parsed.data);
    res.json({ audio });
  } catch (err) {
    await logServerError({ route: '/api/voice/tts', message: err.message, code: err.code, userId: req.user?.uid });
    res.status(err.status || 500).json({ error: err.message || 'Speech synthesis failed.' });
  }
});

export default router;
