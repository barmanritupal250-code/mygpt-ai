import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { documentUpload, imageUpload, handleUploadError, verifyMagicBytes, sanitizeFilename } from '../middleware/upload.js';
import { extractDocumentContent } from '../services/documents.js';

const router = Router();

router.post('/parse', requireAuth, documentUpload.single('file'), handleUploadError, async (req, res) => {
  try {
    const parsed = await extractDocumentContent(req.file);
    res.json({
      document: {
        name: parsed.name,
        ext: parsed.ext,
        mimeType: parsed.mimeType,
        kind: parsed.kind,
        charCount: parsed.charCount,
        wordCount: parsed.wordCount,
        pageCount: parsed.pageCount || null,
        size: req.file.size,
        textContent: parsed.text,
        base64Data: parsed.base64Data,
        preview: parsed.text.slice(0, 600),
      },
    });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || 'Could not process the document.' });
  }
});

router.post('/validate-image', requireAuth, imageUpload.single('file'), handleUploadError, async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image uploaded.' });
  if (!verifyMagicBytes(req.file.buffer, req.file.mimetype)) {
    return res.status(400).json({ error: 'Image content does not match its file type. Upload rejected.' });
  }
  res.json({
    image: {
      name: sanitizeFilename(req.file.originalname),
      mimeType: req.file.mimetype,
      size: req.file.size,
      kind: 'image',
      base64Data: req.file.buffer.toString('base64'),
    },
  });
});

export default router;
