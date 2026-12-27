import path from 'node:path';
import mammoth from 'mammoth';
import { verifyMagicBytes, sanitizeFilename } from '../middleware/upload.js';

export async function extractDocumentContent(file) {
  if (!file || !file.buffer) {
    const err = new Error('No document file provided.');
    err.status = 400;
    throw err;
  }

  const name = sanitizeFilename(file.originalname);
  const ext = path.extname(name).toLowerCase();

  let detectedMime = file.mimetype;
  if (ext === '.pdf') detectedMime = 'application/pdf';
  else if (ext === '.docx') detectedMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  else if (ext === '.txt') detectedMime = 'text/plain';

  if (!verifyMagicBytes(file.buffer, detectedMime)) {
    const err = new Error('File content does not match its extension. Upload rejected for security.');
    err.status = 400;
    throw err;
  }

  if (ext === '.txt') {
    const text = file.buffer.toString('utf8').replace(/\0/g, '').trim();
    return {
      name,
      ext,
      mimeType: 'text/plain',
      text: text.slice(0, 120000),
      charCount: text.length,
      wordCount: text ? text.split(/\s+/).length : 0,
      kind: 'text',
    };
  }

  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer: file.buffer });
    const text = String(result.value || '').trim();
    return {
      name,
      ext,
      mimeType: detectedMime,
      text: text.slice(0, 120000),
      charCount: text.length,
      wordCount: text ? text.split(/\s+/).length : 0,
      kind: 'text',
    };
  }

  if (ext === '.pdf') {
    let text = '';
    let pageCount = 0;
    try {
      const mod = await import('pdf-parse/lib/pdf-parse.js');
      const pdfParse = mod.default || mod;
      const parsed = await pdfParse(file.buffer);
      text = String(parsed.text || '').trim();
      pageCount = Number(parsed.numpages || 0);
    } catch {
      // Fallback: still allow sending raw PDF inline to Gemini multimodal model
      text = '';
    }
    return {
      name,
      ext,
      mimeType: 'application/pdf',
      text: text.slice(0, 120000),
      charCount: text.length,
      wordCount: text ? text.split(/\s+/).length : 0,
      pageCount,
      base64Data: file.buffer.length <= 6 * 1024 * 1024 ? file.buffer.toString('base64') : undefined,
      kind: text.length > 50 ? 'text' : 'pdf',
    };
  }

  const err = new Error('Unsupported document type. Allowed formats: PDF, TXT, DOCX.');
  err.status = 400;
  throw err;
}
