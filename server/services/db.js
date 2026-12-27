import crypto from 'node:crypto';
import admin from 'firebase-admin';
import { getDb, getBucket } from '../config/firebase.js';

const { FieldValue } = admin.firestore;

export function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

export function newId() {
  return crypto.randomUUID();
}

function requireDb() {
  const db = getDb();
  if (!db) {
    const err = new Error('Firestore database is not configured. Check Firebase Admin environment variables.');
    err.status = 503;
    err.code = 'FIREBASE_NOT_CONFIGURED';
    throw err;
  }
  return db;
}

function normalizeTs(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value.toDate === 'function') return value.toDate().toISOString();
  return new Date(value).toISOString();
}

function cleanDoc(snap) {
  if (!snap.exists) return null;
  const data = snap.data() || {};
  return {
    id: snap.id,
    ...data,
    createdAt: normalizeTs(data.createdAt),
    updatedAt: normalizeTs(data.updatedAt),
    timestamp: normalizeTs(data.timestamp),
  };
}

// ============================================================
// USERS
// ============================================================
export async function ensureUserProfile(authUser) {
  const db = requireDb();
  const ref = db.collection('users').doc(authUser.uid);
  const snap = await ref.get();
  const now = new Date().toISOString();

  if (!snap.exists) {
    const doc = {
      userId: authUser.uid,
      name: authUser.name || 'User',
      email: authUser.email || '',
      profilePicture: authUser.picture || '',
      role: authUser.isAdmin ? 'admin' : 'user',
      plan: 'free',
      emailVerified: Boolean(authUser.emailVerified),
      disabled: false,
      createdAt: now,
      updatedAt: now,
    };
    await ref.set(doc);
    return doc;
  }

  const existing = cleanDoc(snap);
  const updates = {
    emailVerified: Boolean(authUser.emailVerified),
    updatedAt: now,
  };
  if (authUser.isAdmin && existing.role !== 'admin') {
    updates.role = 'admin';
  }
  await ref.set(updates, { merge: true });
  return { ...existing, ...updates };
}

export async function getUserProfile(userId) {
  const db = requireDb();
  const snap = await db.collection('users').doc(userId).get();
  return cleanDoc(snap);
}

export async function updateUserProfile(userId, patch) {
  const db = requireDb();
  const allowed = {};
  if (typeof patch.name === 'string') allowed.name = patch.name.trim().slice(0, 120);
  if (typeof patch.profilePicture === 'string') allowed.profilePicture = patch.profilePicture.slice(0, 2048);
  allowed.updatedAt = new Date().toISOString();
  await db.collection('users').doc(userId).set(allowed, { merge: true });
  return getUserProfile(userId);
}

export async function listAllUsers(limitCount = 100) {
  const db = requireDb();
  const snap = await db.collection('users').orderBy('createdAt', 'desc').limit(limitCount).get();
  return snap.docs.map(cleanDoc);
}

// ============================================================
// USER SETTINGS
// ============================================================
const DEFAULT_SETTINGS = {
  theme: 'dark',
  accent: 'cosmic',
  language: 'en',
  voiceSettings: {
    voiceURI: '',
    gender: 'any',
    lang: 'en-IN',
    rate: 1.0,
    pitch: 1.0,
    autoPlay: false,
    useServerTts: false,
  },
  aiPreferences: {
    defaultModel: 'gemini-helium',
    defaultPersonality: 'normal',
    customInstructions: '',
    creativity: 0.7,
    responseStyle: 'balanced',
    webSearchDefault: false,
  },
  notifications: true,
  saveHistory: true,
  memoryEnabled: true,
};

export async function getUserSettings(userId) {
  const db = requireDb();
  const snap = await db.collection('userSettings').doc(userId).get();
  if (!snap.exists) return { userId, ...DEFAULT_SETTINGS };
  const data = snap.data() || {};
  return {
    userId,
    ...DEFAULT_SETTINGS,
    ...data,
    voiceSettings: { ...DEFAULT_SETTINGS.voiceSettings, ...(data.voiceSettings || {}) },
    aiPreferences: { ...DEFAULT_SETTINGS.aiPreferences, ...(data.aiPreferences || {}) },
    updatedAt: normalizeTs(data.updatedAt),
  };
}

export async function saveUserSettings(userId, patch) {
  const db = requireDb();
  const current = await getUserSettings(userId);
  const next = {
    userId,
    theme: ['light', 'dark', 'system'].includes(patch.theme) ? patch.theme : current.theme,
    accent: ['cosmic', 'cyan', 'emerald', 'sunset', 'rose'].includes(patch.accent) ? patch.accent : current.accent,
    language:
      typeof patch.language === 'string' && /^[a-zA-Z0-9-]{2,20}$/.test(patch.language)
        ? patch.language
        : current.language,
    voiceSettings: {
      ...current.voiceSettings,
      ...(patch.voiceSettings || {}),
    },
    aiPreferences: {
      ...current.aiPreferences,
      ...(patch.aiPreferences || {}),
    },
    notifications: typeof patch.notifications === 'boolean' ? patch.notifications : current.notifications,
    saveHistory: typeof patch.saveHistory === 'boolean' ? patch.saveHistory : current.saveHistory,
    memoryEnabled: typeof patch.memoryEnabled === 'boolean' ? patch.memoryEnabled : current.memoryEnabled,
    updatedAt: new Date().toISOString(),
  };
  await db.collection('userSettings').doc(userId).set(next, { merge: true });
  return next;
}

// ============================================================
// CONVERSATIONS & MESSAGES
// ============================================================
export async function createConversation(userId, data = {}) {
  const db = requireDb();
  const conversationId = newId();
  const now = new Date().toISOString();
  const doc = {
    conversationId,
    userId,
    title: String(data.title || 'New Chat').trim().slice(0, 200) || 'New Chat',
    folder: String(data.folder || 'General').trim().slice(0, 60) || 'General',
    archived: false,
    pinned: Boolean(data.pinned),
    model: String(data.model || 'gemini-helium').slice(0, 100),
    personality: String(data.personality || 'normal').slice(0, 60),
    messageCount: 0,
    lastInteractionId: '',
    createdAt: now,
    updatedAt: now,
  };
  await db.collection('conversations').doc(conversationId).set(doc);
  return doc;
}

export async function getConversation(conversationId, userId) {
  const db = requireDb();
  const snap = await db.collection('conversations').doc(conversationId).get();
  const doc = cleanDoc(snap);
  if (!doc || doc.userId !== userId) return null;
  return doc;
}

export async function listConversations(userId, { archived = false, search = '', folder = '' } = {}) {
  const db = requireDb();
  const snap = await db
    .collection('conversations')
    .where('userId', '==', userId)
    .orderBy('updatedAt', 'desc')
    .limit(200)
    .get();

  let items = snap.docs.map(cleanDoc).filter((c) => Boolean(c.archived) === Boolean(archived));
  if (folder) {
    items = items.filter((c) => (c.folder || 'General').toLowerCase() === folder.toLowerCase());
  }
  if (search) {
    const q = search.toLowerCase();
    items = items.filter((c) => (c.title || '').toLowerCase().includes(q) || (c.folder || '').toLowerCase().includes(q));
  }
  // Pinned first
  items.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  return items;
}

export async function updateConversation(conversationId, userId, patch) {
  const db = requireDb();
  const existing = await getConversation(conversationId, userId);
  if (!existing) return null;

  const allowed = {};
  if (typeof patch.title === 'string') allowed.title = patch.title.trim().slice(0, 200) || existing.title;
  if (typeof patch.folder === 'string') allowed.folder = patch.folder.trim().slice(0, 60) || 'General';
  if (typeof patch.archived === 'boolean') allowed.archived = patch.archived;
  if (typeof patch.pinned === 'boolean') allowed.pinned = patch.pinned;
  if (typeof patch.model === 'string') allowed.model = patch.model.slice(0, 100);
  if (typeof patch.personality === 'string') allowed.personality = patch.personality.slice(0, 60);
  if (typeof patch.lastInteractionId === 'string') allowed.lastInteractionId = patch.lastInteractionId.slice(0, 200);
  allowed.updatedAt = new Date().toISOString();

  await db.collection('conversations').doc(conversationId).set(allowed, { merge: true });
  return { ...existing, ...allowed };
}

export async function deleteConversation(conversationId, userId) {
  const db = requireDb();
  const existing = await getConversation(conversationId, userId);
  if (!existing) return false;

  const msgSnap = await db.collection('messages').where('conversationId', '==', conversationId).where('userId', '==', userId).get();
  const batchSize = 400;
  for (let i = 0; i < msgSnap.docs.length; i += batchSize) {
    const batch = db.batch();
    msgSnap.docs.slice(i, i + batchSize).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  await db.collection('conversations').doc(conversationId).delete();
  return true;
}

export async function addMessage(conversationId, userId, data) {
  const db = requireDb();
  const messageId = data.messageId || newId();
  const now = new Date().toISOString();
  const doc = {
    messageId,
    conversationId,
    userId,
    role: ['user', 'assistant', 'system'].includes(data.role) ? data.role : 'user',
    content: String(data.content || '').slice(0, 100000),
    attachments: Array.isArray(data.attachments) ? data.attachments.slice(0, 10) : [],
    citations: Array.isArray(data.citations) ? data.citations.slice(0, 30) : [],
    model: data.model ? String(data.model).slice(0, 100) : '',
    interactionId: data.interactionId ? String(data.interactionId).slice(0, 200) : '',
    webSearchUsed: Boolean(data.webSearchUsed),
    edited: Boolean(data.edited),
    timestamp: now,
  };
  await db.collection('messages').doc(messageId).set(doc);
  await db
    .collection('conversations')
    .doc(conversationId)
    .set(
      {
        updatedAt: now,
        messageCount: FieldValue.increment(1),
        ...(data.interactionId ? { lastInteractionId: data.interactionId } : {}),
      },
      { merge: true }
    );
  return doc;
}

export async function listMessages(conversationId, userId, limitCount = 200) {
  const db = requireDb();
  const conv = await getConversation(conversationId, userId);
  if (!conv) return null;
  const snap = await db
    .collection('messages')
    .where('conversationId', '==', conversationId)
    .where('userId', '==', userId)
    .orderBy('timestamp', 'asc')
    .limit(limitCount)
    .get();
  return snap.docs.map(cleanDoc);
}

export async function updateMessageContent(messageId, userId, newContent) {
  const db = requireDb();
  const ref = db.collection('messages').doc(messageId);
  const snap = await ref.get();
  if (!snap.exists) return null;
  const doc = cleanDoc(snap);
  if (doc.userId !== userId) return null;
  await ref.set({ content: String(newContent).slice(0, 100000), edited: true }, { merge: true });
  return { ...doc, content: String(newContent).slice(0, 100000), edited: true };
}

export async function deleteMessagesAfter(conversationId, userId, timestampIso, inclusive = false) {
  const db = requireDb();
  const snap = await db
    .collection('messages')
    .where('conversationId', '==', conversationId)
    .where('userId', '==', userId)
    .get();
  const toDelete = snap.docs.filter((d) => {
    const ts = normalizeTs(d.data().timestamp);
    if (!ts) return false;
    return inclusive ? ts >= timestampIso : ts > timestampIso;
  });
  for (let i = 0; i < toDelete.length; i += 400) {
    const batch = db.batch();
    toDelete.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  return toDelete.length;
}

// ============================================================
// MEMORIES
// ============================================================
export async function listMemories(userId) {
  const db = requireDb();
  const snap = await db
    .collection('memories')
    .where('userId', '==', userId)
    .orderBy('createdAt', 'desc')
    .limit(100)
    .get();
  return snap.docs.map(cleanDoc);
}

export async function createMemory(userId, content, category = 'preference') {
  const db = requireDb();
  const memoryId = newId();
  const now = new Date().toISOString();
  const doc = {
    memoryId,
    userId,
    content: String(content).trim().slice(0, 2000),
    category: String(category || 'preference').slice(0, 60),
    approved: true,
    createdAt: now,
    updatedAt: now,
  };
  await db.collection('memories').doc(memoryId).set(doc);
  return doc;
}

export async function updateMemory(memoryId, userId, patch) {
  const db = requireDb();
  const ref = db.collection('memories').doc(memoryId);
  const snap = await ref.get();
  if (!snap.exists || snap.data().userId !== userId) return null;
  const updates = {
    updatedAt: new Date().toISOString(),
  };
  if (typeof patch.content === 'string') updates.content = patch.content.trim().slice(0, 2000);
  if (typeof patch.category === 'string') updates.category = patch.category.trim().slice(0, 60);
  if (typeof patch.approved === 'boolean') updates.approved = patch.approved;
  await ref.set(updates, { merge: true });
  return { ...cleanDoc(snap), ...updates };
}

export async function deleteMemory(memoryId, userId) {
  const db = requireDb();
  const ref = db.collection('memories').doc(memoryId);
  const snap = await ref.get();
  if (!snap.exists || snap.data().userId !== userId) return false;
  await ref.delete();
  return true;
}

export async function clearAllMemories(userId) {
  const db = requireDb();
  const snap = await db.collection('memories').where('userId', '==', userId).get();
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = db.batch();
    snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  return snap.docs.length;
}

// ============================================================
// GENERATED IMAGES
// ============================================================
export async function saveGeneratedImage(userId, data) {
  const db = requireDb();
  const imageId = newId();
  const now = new Date().toISOString();
  let storagePath = '';
  let publicUrl = '';

  const bucket = getBucket();
  if (bucket && data.base64Data) {
    const ext = data.mimeType === 'image/jpeg' ? 'jpg' : 'png';
    storagePath = `users/${userId}/generated/${imageId}.${ext}`;
    const file = bucket.file(storagePath);
    const buffer = Buffer.from(data.base64Data, 'base64');
    await file.save(buffer, {
      contentType: data.mimeType || 'image/png',
      metadata: { cacheControl: 'private, max-age=86400' },
    });
    const [signedUrl] = await file.getSignedUrl({
      action: 'read',
      expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    publicUrl = signedUrl;
  }

  const doc = {
    imageId,
    userId,
    prompt: String(data.prompt || '').slice(0, 2000),
    style: String(data.style || 'none').slice(0, 60),
    aspectRatio: String(data.aspectRatio || '1:1').slice(0, 20),
    model: String(data.model || '').slice(0, 100),
    mimeType: String(data.mimeType || 'image/png'),
    storagePath,
    url: publicUrl,
    createdAt: now,
  };
  await db.collection('generatedImages').doc(imageId).set(doc);
  return {
    ...doc,
    dataUrl: publicUrl || (data.base64Data ? `data:${doc.mimeType};base64,${data.base64Data}` : ''),
  };
}

export async function listGeneratedImages(userId, limitCount = 50) {
  const db = requireDb();
  const snap = await db
    .collection('generatedImages')
    .where('userId', '==', userId)
    .orderBy('createdAt', 'desc')
    .limit(limitCount)
    .get();

  const bucket = getBucket();
  const items = [];
  for (const d of snap.docs) {
    const doc = cleanDoc(d);
    if (bucket && doc.storagePath) {
      try {
        const [signedUrl] = await bucket.file(doc.storagePath).getSignedUrl({
          action: 'read',
          expires: Date.now() + 60 * 60 * 1000,
        });
        doc.url = signedUrl;
      } catch {
        // Keep stored URL if signing fails
      }
    }
    items.push(doc);
  }
  return items;
}

export async function deleteGeneratedImage(imageId, userId) {
  const db = requireDb();
  const ref = db.collection('generatedImages').doc(imageId);
  const snap = await ref.get();
  if (!snap.exists || snap.data().userId !== userId) return false;
  const doc = snap.data();
  const bucket = getBucket();
  if (bucket && doc.storagePath) {
    await bucket.file(doc.storagePath).delete({ ignoreNotFound: true }).catch(() => {});
  }
  await ref.delete();
  return true;
}

// ============================================================
// USAGE TRACKING
// ============================================================
export async function getTodayUsage(userId) {
  const db = requireDb();
  const date = todayKey();
  const docId = `${userId}_${date}`;
  const snap = await db.collection('usage').doc(docId).get();
  if (!snap.exists) {
    return { userId, date, requestCount: 0, tokenUsage: 0, imageCount: 0 };
  }
  return cleanDoc(snap);
}

export async function incrementUsage(userId, { requests = 0, tokens = 0, images = 0 } = {}) {
  const db = requireDb();
  const date = todayKey();
  const docId = `${userId}_${date}`;
  const ref = db.collection('usage').doc(docId);
  await ref.set(
    {
      userId,
      date,
      requestCount: FieldValue.increment(Math.max(0, requests)),
      tokenUsage: FieldValue.increment(Math.max(0, Math.round(tokens))),
      imageCount: FieldValue.increment(Math.max(0, images)),
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
  return getTodayUsage(userId);
}

export async function getUserUsageStats(userId, days = 14) {
  const db = requireDb();
  const snap = await db.collection('usage').where('userId', '==', userId).limit(60).get();
  const rows = snap.docs
    .map(cleanDoc)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, days);

  const totals = rows.reduce(
    (acc, r) => {
      acc.requestCount += Number(r.requestCount || 0);
      acc.tokenUsage += Number(r.tokenUsage || 0);
      acc.imageCount += Number(r.imageCount || 0);
      return acc;
    },
    { requestCount: 0, tokenUsage: 0, imageCount: 0 }
  );

  return { today: rows.find((r) => r.date === todayKey()) || { date: todayKey(), requestCount: 0, tokenUsage: 0, imageCount: 0 }, totals, history: rows };
}

// ============================================================
// ADMIN CONFIG & ERROR LOGS
// ============================================================
export async function getAdminConfig() {
  const db = getDb();
  if (!db) return null;
  try {
    const snap = await db.collection('adminConfig').doc('global').get();
    return snap.exists ? snap.data() : {};
  } catch {
    return {};
  }
}

export async function saveAdminConfig(patch, adminUid) {
  const db = requireDb();
  const next = {
    ...patch,
    updatedBy: adminUid,
    updatedAt: new Date().toISOString(),
  };
  await db.collection('adminConfig').doc('global').set(next, { merge: true });
  return next;
}

export async function logServerError({ route, message, code, userId = null, severity = 'error' }) {
  const db = getDb();
  if (!db) return;
  try {
    await db.collection('errorLogs').add({
      route: String(route || '').slice(0, 200),
      message: String(message || '').slice(0, 1000),
      code: String(code || 'ERROR').slice(0, 80),
      userId: userId || '',
      severity,
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Do not throw from logger
  }
}

export async function listErrorLogs(limitCount = 50) {
  const db = requireDb();
  const snap = await db.collection('errorLogs').orderBy('timestamp', 'desc').limit(limitCount).get();
  return snap.docs.map(cleanDoc);
}

export async function getGlobalUsageAnalytics() {
  const db = requireDb();
  const [usersSnap, convsSnap, usageSnap] = await Promise.all([
    db.collection('users').get(),
    db.collection('conversations').get(),
    db.collection('usage').orderBy('date', 'desc').limit(300).get(),
  ]);

  let totalRequests = 0;
  let totalTokens = 0;
  let totalImages = 0;
  const byDate = {};

  usageSnap.docs.forEach((d) => {
    const r = d.data();
    totalRequests += Number(r.requestCount || 0);
    totalTokens += Number(r.tokenUsage || 0);
    totalImages += Number(r.imageCount || 0);
    const dt = r.date || 'unknown';
    byDate[dt] = byDate[dt] || { date: dt, requests: 0, tokens: 0, images: 0 };
    byDate[dt].requests += Number(r.requestCount || 0);
    byDate[dt].tokens += Number(r.tokenUsage || 0);
    byDate[dt].images += Number(r.imageCount || 0);
  });

  return {
    totalUsers: usersSnap.size,
    totalConversations: convsSnap.size,
    totalRequests,
    totalTokens,
    totalImages,
    dailyBreakdown: Object.values(byDate).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14),
  };
}

// ============================================================
// CASCADING USER DATA DELETION
// ============================================================
export async function deleteAllUserData(userId) {
  const db = requireDb();
  const collections = ['conversations', 'messages', 'memories', 'generatedImages', 'usage'];
  for (const col of collections) {
    const snap = await db.collection(col).where('userId', '==', userId).get();
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = db.batch();
      snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
  await db.collection('userSettings').doc(userId).delete().catch(() => {});
  await db.collection('users').doc(userId).delete().catch(() => {});

  const bucket = getBucket();
  if (bucket) {
    await bucket.deleteFiles({ prefix: `users/${userId}/` }).catch(() => {});
  }
}

export async function clearUserChatHistory(userId) {
  const db = requireDb();
  for (const col of ['conversations', 'messages']) {
    const snap = await db.collection(col).where('userId', '==', userId).get();
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = db.batch();
      snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
}
