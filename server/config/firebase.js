import fs from 'node:fs';
import path from 'node:path';
import admin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import { env } from './env.js';

let firebaseApp = null;
let firestoreDb = null;
let initAttempted = false;
let initError = null;

function resolveCredential() {
  if (env.firebaseServiceAccountJson) {
    const parsed = JSON.parse(env.firebaseServiceAccountJson);
    if (parsed.private_key) {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return admin.credential.cert(parsed);
  }

  if (env.firebaseServiceAccountPath) {
    const fullPath = path.resolve(env.firebaseServiceAccountPath);
    if (fs.existsSync(fullPath)) {
      const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      return admin.credential.cert(parsed);
    }
  }

  if (env.firebaseProjectId && env.firebaseClientEmail && env.firebasePrivateKey) {
    return admin.credential.cert({
      projectId: env.firebaseProjectId,
      clientEmail: env.firebaseClientEmail,
      privateKey: env.firebasePrivateKey,
    });
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return admin.credential.applicationDefault();
  }

  return null;
}

export function initFirebase() {
  if (initAttempted) return { app: firebaseApp, db: firestoreDb, error: initError };
  initAttempted = true;

  try {
    const credential = resolveCredential();
    if (!credential) {
      initError = 'Firebase Admin credentials are not configured in environment variables.';
      return { app: null, db: null, error: initError };
    }

    const options = { credential };
    if (env.firebaseProjectId) options.projectId = env.firebaseProjectId;
    if (env.firebaseStorageBucket) options.storageBucket = env.firebaseStorageBucket;

    firebaseApp = admin.apps.length ? admin.app() : admin.initializeApp(options);
    firestoreDb =
      env.firebaseDatabaseId && env.firebaseDatabaseId !== '(default)'
        ? getFirestore(firebaseApp, env.firebaseDatabaseId)
        : getFirestore(firebaseApp);

    firestoreDb.settings({ ignoreUndefinedProperties: true });
    initError = null;
    return { app: firebaseApp, db: firestoreDb, error: null };
  } catch (err) {
    initError = err instanceof Error ? err.message : String(err);
    console.error('[Firebase] Initialization failed:', initError);
    return { app: null, db: null, error: initError };
  }
}

export function getFirebaseAuth() {
  const { app } = initFirebase();
  return app ? admin.auth(app) : null;
}

export function getDb() {
  const { db } = initFirebase();
  return db;
}

export function getBucket() {
  const { app } = initFirebase();
  if (!app || !env.firebaseStorageBucket) return null;
  try {
    return admin.storage(app).bucket(env.firebaseStorageBucket);
  } catch {
    return null;
  }
}

export function getFirebaseHealth() {
  const { app, db, error } = initFirebase();
  return {
    initialized: Boolean(app && db),
    hasStorage: Boolean(app && env.firebaseStorageBucket),
    databaseId: env.firebaseDatabaseId,
    projectId: env.firebaseProjectId || null,
    error: error || null,
  };
}
