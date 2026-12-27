import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env, getConfigStatus } from './config/env.js';
import { initFirebase, getFirebaseHealth } from './config/firebase.js';
import { apiLimiter } from './middleware/rateLimit.js';

import configRouter from './routes/config.js';
import authRouter from './routes/auth.js';
import chatRouter from './routes/chat.js';
import conversationsRouter from './routes/conversations.js';
import imagesRouter from './routes/images.js';
import documentsRouter from './routes/documents.js';
import voiceRouter from './routes/voice.js';
import memoriesRouter from './routes/memories.js';
import settingsRouter from './routes/settings.js';
import adminRouter from './routes/admin.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '../public');

export function createApp() {
  initFirebase();
  const app = express();

  if (env.trustProxy) {
    app.set('trust proxy', 1);
  }

  // Security headers with CSP allowing Firebase Web SDK & Google Fonts
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            'https://www.gstatic.com',
            'https://apis.google.com',
          ],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://lh3.googleusercontent.com', 'https://storage.googleapis.com', 'https://firebasestorage.googleapis.com'],
          connectSrc: [
            "'self'",
            'https://*.googleapis.com',
            'https://*.firebaseio.com',
            'https://identitytoolkit.googleapis.com',
            'https://securetoken.googleapis.com',
            'https://www.gstatic.com',
          ],
          frameSrc: ["'self'", 'https://*.firebaseapp.com', 'https://accounts.google.com'],
          mediaSrc: ["'self'", 'blob:', 'data:'],
          workerSrc: ["'self'", 'blob:'],
          objectSrc: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(
    cors({
      origin: env.isProd ? [env.appOrigin] : true,
      credentials: true,
    })
  );

  app.use(express.json({ limit: '16mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Health check (unauthenticated, safe)
  app.get('/api/health', (_req, res) => {
    const status = getConfigStatus();
    res.json({
      ok: true,
      app: 'MYGPT AI',
      timestamp: new Date().toISOString(),
      uptimeSec: Math.round(process.uptime()),
      geminiConfigured: status.geminiConfigured,
      firebaseConfigured: status.firebaseConfigured,
      firebase: getFirebaseHealth(),
    });
  });

  // Rate-limited REST API routes
  app.use('/api', apiLimiter);
  app.use('/api/config', configRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/conversations', conversationsRouter);
  app.use('/api/images', imagesRouter);
  app.use('/api/documents', documentsRouter);
  app.use('/api/voice', voiceRouter);
  app.use('/api/memories', memoriesRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/admin', adminRouter);

  // Unknown API route handler
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Static frontend
  app.use(
    express.static(publicDir, {
      maxAge: env.isProd ? '1d' : 0,
      index: 'index.html',
    })
  );

  // SPA fallback
  app.get('*', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  // Central error handler
  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) {
      console.error('[Server Error]', err.message);
    }
    res.status(status).json({
      error: env.isProd && status >= 500 ? 'Internal server error.' : err.message || 'Unexpected error.',
      code: err.code || 'SERVER_ERROR',
    });
  });

  return app;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const app = createApp();
  const status = getConfigStatus();
  app.listen(env.port, '0.0.0.0', () => {
    console.log(`\n🚀 MYGPT AI server running at http://localhost:${env.port}`);
    console.log(`   Gemini API: ${status.geminiConfigured ? '✅ Configured' : '⚠️  Missing GEMINI_API_KEY'}`);
    console.log(`   Firebase:   ${status.firebaseConfigured ? '✅ Configured' : '⚠️  Configure Firebase env vars'}`);
    console.log(`   Search:     ${status.webSearchConfigured ? '✅ Ready' : '⚠️  Needs API key'}\n`);
  });
}
