import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../server/index.js';
import { buildSystemInstruction } from '../server/services/gemini.js';
import { verifyMagicBytes, sanitizeFilename } from '../server/middleware/upload.js';
import { formatSearchContext } from '../server/services/search.js';
import { getAvailableModels, PERSONALITIES, IMAGE_STYLES } from '../server/config/models.js';

const app = createApp();

describe('MYGPT AI – API Security & Contract Tests', () => {
  test('GET /api/health returns healthy status without leaking secrets', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.app, 'MYGPT AI');
    assert.equal(typeof res.body.geminiConfigured, 'boolean');
    assert.equal(typeof res.body.firebaseConfigured, 'boolean');
    const serialized = JSON.stringify(res.body);
    assert.equal(serialized.includes('PRIVATE_KEY'), false);
    assert.equal(serialized.includes('GEMINI_API_KEY'), false);
  });

  test('GET /api/config exposes safe models, personalities, styles & accurate availability', async () => {
    const res = await request(app).get('/api/config');
    assert.equal(res.status, 200);
    assert.equal(res.body.appName, 'MYGPT AI');
    assert.ok(Array.isArray(res.body.models) && res.body.models.length >= 6);
    assert.ok(Array.isArray(res.body.personalities) && res.body.personalities.length === 7);
    assert.ok(Array.isArray(res.body.imageStyles) && res.body.imageStyles.length >= 6);
    // Ensure server never lies about model availability when API key is unset
    if (!res.body.status.geminiConfigured) {
      const geminiChat = res.body.models.find((m) => m.id === 'gemini-helium');
      assert.equal(geminiChat.available, false);
      assert.ok(geminiChat.unavailableReason);
    }
    // Never leak server keys
    assert.equal(JSON.stringify(res.body).includes('serviceAccount'), false);
  });

  test('Protected endpoints reject unauthenticated requests with 401', async () => {
    const protectedEndpoints = [
      ['post', '/api/auth/session'],
      ['delete', '/api/auth/account'],
      ['post', '/api/chat/stream'],
      ['get', '/api/conversations'],
      ['post', '/api/conversations'],
      ['get', '/api/images'],
      ['post', '/api/images/generate'],
      ['post', '/api/documents/parse'],
      ['get', '/api/memories'],
      ['post', '/api/memories'],
      ['get', '/api/settings'],
      ['put', '/api/settings'],
      ['get', '/api/admin/overview'],
      ['put', '/api/admin/config'],
    ];

    for (const [method, url] of protectedEndpoints) {
      const res = await request(app)[method](url).send({});
      assert.equal(res.status, 401, `${method.toUpperCase()} ${url} must require auth`);
    }
  });

  test('Unknown API route returns 404 JSON', async () => {
    const res = await request(app).get('/api/does-not-exist');
    assert.equal(res.status, 404);
    assert.ok(res.body.error);
  });

  test('SPA static shell and PWA manifest serve correctly with CSP headers', async () => {
    const htmlRes = await request(app).get('/');
    assert.equal(htmlRes.status, 200);
    assert.ok(htmlRes.text.includes('MYGPT AI'));
    assert.ok(htmlRes.headers['content-security-policy'], 'CSP header must be set');
    assert.equal(htmlRes.headers['x-content-type-options'], 'nosniff');

    const manifestRes = await request(app).get('/manifest.json');
    assert.equal(manifestRes.status, 200);
    assert.equal(manifestRes.body.short_name, 'MYGPT AI');
  });

  test('Security helpers: filename sanitization & magic byte validation', () => {
    assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd');
    assert.equal(sanitizeFilename('my report<script>.pdf'), 'my report_script_.pdf');

    // Valid PNG magic bytes
    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(verifyMagicBytes(pngBuf, 'image/png'), true);
    assert.equal(verifyMagicBytes(Buffer.from('not a png'), 'image/png'), false);

    // Valid PDF magic bytes
    assert.equal(verifyMagicBytes(Buffer.from('%PDF-1.7 hello'), 'application/pdf'), true);
    assert.equal(verifyMagicBytes(Buffer.from('MZ executable'), 'application/pdf'), false);

    // Plain text rejects null bytes
    assert.equal(verifyMagicBytes(Buffer.from('Hello world'), 'text/plain'), true);
    assert.equal(verifyMagicBytes(Buffer.from([0x41, 0x00, 0x42]), 'text/plain'), false);
  });

  test('Prompt builder supports personalities, Assamese/Hindi/English, memories & web search', () => {
    const inst = buildSystemInstruction({
      personalityId: 'teacher',
      language: 'as',
      customInstructions: 'Always encourage curiosity.',
      memories: [{ content: 'User studies computer science in Guwahati.', approved: true }],
      webSearchEnabled: true,
      webSearchContext: formatSearchContext([{ title: 'Example', url: 'https://example.com', snippet: 'Fact' }]),
    });
    assert.ok(inst.includes('teacher'));
    assert.ok(inst.includes('Assamese'));
    assert.ok(inst.includes('Guwahati'));
    assert.ok(inst.includes('Always encourage curiosity'));
    assert.ok(inst.includes('https://example.com'));
  });

  test('Model registry & presets integrity', () => {
    const models = getAvailableModels({ disabledModels: ['gemini-3.5-flash-lite'] });
    const lite = models.find((m) => m.id === 'gemini-3.5-flash-lite');
    assert.equal(lite.enabledByAdmin, false);
    assert.equal(lite.available, false);
    assert.equal(PERSONALITIES.length, 7);
    assert.ok(IMAGE_STYLES.some((s) => s.id === 'photorealistic'));
  });

  test('Firestore & Storage security rules files exist and enforce default deny', () => {
    const fsRules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
    assert.ok(fsRules.includes("rules_version = '2';"));
    assert.ok(fsRules.includes('allow read, write: if false;'));
    assert.equal(/allow\s+[\w,\s]+:\s*if\s+true\s*;/.test(fsRules), false, 'Must not contain open allow true rules');

    const stRules = fs.readFileSync(path.resolve('storage.rules'), 'utf8');
    assert.ok(stRules.includes("rules_version = '2';"));
    assert.ok(stRules.includes('allow read, write: if false;'));
  });
});
