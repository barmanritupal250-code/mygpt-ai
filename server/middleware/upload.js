import multer from 'multer';
import path from 'node:path';
import { env } from '../config/env.js';

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const ALLOWED_DOC_EXTS = new Set(['.pdf', '.txt', '.docx']);

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/wav',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
]);

export function sanitizeFilename(name) {
  const base = path.basename(String(name || 'file')).replace(/[^\w.\- ]+/g, '_');
  return base.slice(0, 120) || 'file';
}

export function verifyMagicBytes(buffer, mimeType) {
  if (!buffer || buffer.length < 4) return false;
  switch (mimeType) {
    case 'image/png':
      return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/gif':
      return buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46;
    case 'image/webp':
      return buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    case 'application/pdf':
      return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      // DOCX is a ZIP container
      return buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05);
    case 'text/plain':
      // Reject obvious binary files containing null bytes
      return !buffer.subarray(0, Math.min(buffer.length, 4096)).includes(0x00);
    default:
      return true;
  }
}

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.limits.maxImageSizeMb * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype) || !ALLOWED_IMAGE_EXTS.has(ext)) {
      return cb(new Error('Only PNG, JPEG, WEBP, and GIF images are allowed.'));
    }
    return cb(null, true);
  },
});

export const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.limits.maxFileSizeMb * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_DOC_MIMES.has(file.mimetype) && !ALLOWED_DOC_EXTS.has(ext)) {
      return cb(new Error('Only PDF, TXT, and DOCX documents are supported.'));
    }
    if (!ALLOWED_DOC_EXTS.has(ext)) {
      return cb(new Error('Unsupported document file extension. Allowed: .pdf, .txt, .docx'));
    }
    return cb(null, true);
  },
});

export const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_AUDIO_MIMES.has(file.mimetype)) {
      return cb(new Error('Unsupported audio format.'));
    }
    return cb(null, true);
  },
});

export function handleUploadError(err, _req, res, next) {
  if (!err) return next();
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Uploaded file exceeds the allowed size limit.' });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }
  return res.status(400).json({ error: err.message || 'Invalid uploaded file.' });
}
