import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

const parseIntEnv = (val, fallback) => {
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const parseListEnv = (val) =>
  String(val || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

function hasServiceAccountFile(p) {
  if (!p) return false;
  try {
    return fs.existsSync(path.resolve(p));
  } catch {
    return false;
  }
}

export const env = {
  port: parseIntEnv(process.env.PORT, 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  appOrigin: process.env.APP_ORIGIN || 'http://localhost:3000',
  trustProxy: process.env.TRUST_PROXY === 'true' || process.env.TRUST_PROXY === '1',

  // AI Providers
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiApiVersion: (process.env.GEMINI_API_VERSION || 'v1beta').trim(),
  defaultChatModel: (process.env.DEFAULT_CHAT_MODEL || 'gemini-helium').trim(),
  defaultImageModel: (process.env.DEFAULT_IMAGE_MODEL || 'gemini-nano-banana-2.1').trim(),
  defaultTranscribeModel: (process.env.DEFAULT_TRANSCRIBE_MODEL || 'gemini-transcribe-1').trim(),
  defaultTtsModel: (process.env.DEFAULT_TTS_MODEL || 'gemini-3.8-flash-lite-tts').trim(),

  openaiApiKey: (process.env.OPENAI_API_KEY || '').trim(),
  openaiBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),

  // Web search
  searchProvider: (process.env.SEARCH_PROVIDER || 'gemini').trim().toLowerCase(),
  tavilyApiKey: (process.env.TAVILY_API_KEY || '').trim(),
  braveSearchApiKey: (process.env.BRAVE_SEARCH_API_KEY || '').trim(),

  // Firebase Admin
  firebaseServiceAccountPath: (process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '').trim(),
  firebaseServiceAccountJson: (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim(),
  firebaseProjectId: (process.env.FIREBASE_PROJECT_ID || process.env.FIREBASE_WEB_PROJECT_ID || '').trim(),
  firebaseClientEmail: (process.env.FIREBASE_CLIENT_EMAIL || '').trim(),
  firebasePrivateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
  firebaseDatabaseId: (process.env.FIREBASE_DATABASE_ID || '(default)').trim(),
  firebaseStorageBucket: (process.env.FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_WEB_STORAGE_BUCKET || '').trim(),

  // Firebase Web SDK (public config only)
  firebaseWebConfig: {
    apiKey: (process.env.FIREBASE_WEB_API_KEY || '').trim(),
    authDomain: (process.env.FIREBASE_WEB_AUTH_DOMAIN || '').trim(),
    projectId: (process.env.FIREBASE_WEB_PROJECT_ID || '').trim(),
    storageBucket: (process.env.FIREBASE_WEB_STORAGE_BUCKET || '').trim(),
    messagingSenderId: (process.env.FIREBASE_WEB_MESSAGING_SENDER_ID || '').trim(),
    appId: (process.env.FIREBASE_WEB_APP_ID || '').trim(),
    measurementId: (process.env.FIREBASE_WEB_MEASUREMENT_ID || '').trim(),
  },

  // Admin allowlist (strictly server-side)
  adminEmails: parseListEnv(process.env.ADMIN_EMAILS),

  // Limits
  limits: {
    dailyRequestsFree: parseIntEnv(process.env.DAILY_REQUEST_LIMIT_FREE, 50),
    dailyTokensFree: parseIntEnv(process.env.DAILY_TOKEN_LIMIT_FREE, 100000),
    dailyImagesFree: parseIntEnv(process.env.DAILY_IMAGE_LIMIT_FREE, 10),
    dailyRequestsPro: parseIntEnv(process.env.DAILY_REQUEST_LIMIT_PRO, 500),
    dailyTokensPro: parseIntEnv(process.env.DAILY_TOKEN_LIMIT_PRO, 1000000),
    dailyImagesPro: parseIntEnv(process.env.DAILY_IMAGE_LIMIT_PRO, 100),
    maxFileSizeMb: parseIntEnv(process.env.MAX_FILE_SIZE_MB, 10),
    maxImageSizeMb: parseIntEnv(process.env.MAX_IMAGE_SIZE_MB, 8),
    rateLimitWindowMs: parseIntEnv(process.env.RATE_LIMIT_WINDOW_MS, 60000),
    rateLimitMaxRequests: parseIntEnv(process.env.RATE_LIMIT_MAX_REQUESTS, 60),
    aiRateLimitMaxRequests: parseIntEnv(process.env.AI_RATE_LIMIT_MAX_REQUESTS, 20),
  },
};

export function getConfigStatus() {
  const geminiConfigured = Boolean(env.geminiApiKey);
  const openaiConfigured = Boolean(env.openaiApiKey);
  const firebaseWebConfigured = Boolean(
    env.firebaseWebConfig.apiKey &&
      env.firebaseWebConfig.authDomain &&
      env.firebaseWebConfig.projectId &&
      env.firebaseWebConfig.appId
  );
  const firebaseAdminConfigured = Boolean(
    env.firebaseServiceAccountJson ||
      hasServiceAccountFile(env.firebaseServiceAccountPath) ||
      (env.firebaseProjectId && env.firebaseClientEmail && env.firebasePrivateKey) ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
  const externalSearchConfigured = Boolean(env.tavilyApiKey || env.braveSearchApiKey);

  const missing = [];
  if (!geminiConfigured) missing.push('GEMINI_API_KEY');
  if (!firebaseWebConfigured) {
    missing.push('FIREBASE_WEB_API_KEY / AUTH_DOMAIN / PROJECT_ID / APP_ID');
  }
  if (!firebaseAdminConfigured) {
    missing.push('FIREBASE_SERVICE_ACCOUNT_PATH (or JSON / CLIENT_EMAIL + PRIVATE_KEY)');
  }

  return {
    geminiConfigured,
    openaiConfigured,
    firebaseWebConfigured,
    firebaseAdminConfigured,
    firebaseConfigured: firebaseWebConfigured && firebaseAdminConfigured,
    storageConfigured: Boolean(env.firebaseStorageBucket),
    webSearchConfigured: geminiConfigured || externalSearchConfigured,
    externalSearchConfigured,
    missing,
  };
}
