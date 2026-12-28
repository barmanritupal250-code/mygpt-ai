// On-device persistence for Local/Standalone APK mode (when Firebase isn't configured yet)
// Passwords are NEVER stored in plaintext — always hashed with Web Crypto PBKDF2-SHA256 + random salt.

const KEYS = {
  users: 'mygpt_local_users_v1',
  session: 'mygpt_local_session_v1',
  dataPrefix: 'mygpt_local_data_v1_',
  apiBase: 'mygpt_server_url_v1',
  geminiKey: 'mygpt_local_gemini_key_v1',
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

export function getConfiguredApiBase() {
  try {
    return (localStorage.getItem(KEYS.apiBase) || '').trim().replace(/\/$/, '');
  } catch {
    return '';
  }
}

export function setConfiguredApiBase(url) {
  try {
    const clean = String(url || '').trim().replace(/\/$/, '');
    if (clean) localStorage.setItem(KEYS.apiBase, clean);
    else localStorage.removeItem(KEYS.apiBase);
  } catch {}
}

export function getLocalGeminiKey() {
  try {
    return (localStorage.getItem(KEYS.geminiKey) || '').trim();
  } catch {
    return '';
  }
}

export function setLocalGeminiKey(key) {
  try {
    const clean = String(key || '').trim();
    if (clean) localStorage.setItem(KEYS.geminiKey, clean);
    else localStorage.removeItem(KEYS.geminiKey);
  } catch {}
}

export function resolveApiUrl(path) {
  const base = getConfiguredApiBase();
  if (base) return `${base}${path}`;
  return path;
}

async function hashPassword(password, saltHex) {
  const enc = new TextEncoder();
  const saltBytes = saltHex
    ? new Uint8Array(saltHex.match(/.{2}/g).map((b) => parseInt(b, 16)))
    : crypto.getRandomValues(new Uint8Array(16));
  const keyMat = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    keyMat,
    256
  );
  const toHex = (arr) => [...new Uint8Array(arr)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { salt: toHex(saltBytes), hash: toHex(bits) };
}

function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : `u_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

// LOCAL AUTH (PBKDF2 salted hashes — never plaintext)
export async function localSignUp(name, email, password) {
  const normEmail = String(email || '').trim().toLowerCase();
  if (!normEmail || !normEmail.includes('@')) throw new Error('Please enter a valid email address.');
  if (!password || password.length < 6) throw new Error('Password must be at least 6 characters.');

  const users = readJson(KEYS.users, []);
  if (users.some((u) => u.email === normEmail)) {
    throw new Error('An account with this email already exists on this device. Try logging in!');
  }
  const { salt, hash } = await hashPassword(password);
  const user = {
    userId: uid(),
    uid: undefined,
    name: (name || normEmail.split('@')[0]).trim().slice(0, 120),
    email: normEmail,
    profilePicture: '',
    salt,
    passwordHash: hash,
    role: 'user',
    plan: 'free',
    emailVerified: true,
    isLocal: true,
    createdAt: new Date().toISOString(),
  };
  user.uid = user.userId;
  users.push(user);
  writeJson(KEYS.users, users);
  const safe = stripSecret(user);
  writeJson(KEYS.session, safe);
  return safe;
}

export async function localSignIn(email, password) {
  const normEmail = String(email || '').trim().toLowerCase();
  const users = readJson(KEYS.users, []);
  const found = users.find((u) => u.email === normEmail);
  if (!found) {
    throw new Error('No account found with this email on this device. Please tap Sign Up or Continue as Guest.');
  }
  const { hash } = await hashPassword(password, found.salt);
  if (hash !== found.passwordHash) {
    throw new Error('Incorrect password. Please try again.');
  }
  const safe = stripSecret(found);
  writeJson(KEYS.session, safe);
  return safe;
}

export function localGuestSignIn() {
  const user = {
    userId: 'guest_local_user',
    uid: 'guest_local_user',
    name: 'Guest User',
    email: 'guest@mygpt.local',
    profilePicture: '',
    role: 'user',
    plan: 'free',
    emailVerified: true,
    isLocal: true,
    isGuest: true,
    createdAt: new Date().toISOString(),
  };
  writeJson(KEYS.session, user);
  return user;
}

export async function localResetPassword(email, newPassword) {
  const normEmail = String(email || '').trim().toLowerCase();
  const users = readJson(KEYS.users, []);
  const idx = users.findIndex((u) => u.email === normEmail);
  if (idx === -1) throw new Error('No local account found with that email.');
  if (!newPassword || newPassword.length < 6) throw new Error('New password must be at least 6 characters.');
  const { salt, hash } = await hashPassword(newPassword);
  users[idx].salt = salt;
  users[idx].passwordHash = hash;
  writeJson(KEYS.users, users);
  return true;
}

export async function localChangePassword(userId, currentPassword, newPassword) {
  const users = readJson(KEYS.users, []);
  const idx = users.findIndex((u) => u.userId === userId);
  if (idx === -1) throw new Error('Guest accounts cannot change password. Sign up for a full account.');
  const { hash } = await hashPassword(currentPassword, users[idx].salt);
  if (hash !== users[idx].passwordHash) throw new Error('Current password is incorrect.');
  const next = await hashPassword(newPassword);
  users[idx].salt = next.salt;
  users[idx].passwordHash = next.hash;
  writeJson(KEYS.users, users);
}

export function getLocalSession() {
  return readJson(KEYS.session, null);
}

export function localSignOut() {
  try {
    localStorage.removeItem(KEYS.session);
  } catch {}
}

export function localDeleteAccount(userId) {
  const users = readJson(KEYS.users, []).filter((u) => u.userId !== userId);
  writeJson(KEYS.users, users);
  try {
    localStorage.removeItem(KEYS.dataPrefix + userId);
    localStorage.removeItem(KEYS.session);
  } catch {}
}

export function localUpdateProfile(userId, patch) {
  const users = readJson(KEYS.users, []);
  const idx = users.findIndex((u) => u.userId === userId);
  if (idx !== -1) {
    if (typeof patch.name === 'string') users[idx].name = patch.name.trim().slice(0, 120);
    if (typeof patch.profilePicture === 'string') users[idx].profilePicture = patch.profilePicture.slice(0, 2048);
    writeJson(KEYS.users, users);
  }
  const sess = getLocalSession();
  if (sess && sess.userId === userId) {
    const updated = { ...sess, ...patch };
    writeJson(KEYS.session, updated);
    return updated;
  }
  return sess;
}

function stripSecret(u) {
  const { passwordHash, salt, ...safe } = u;
  return safe;
}

// LOCAL DATA STORE (Conversations, Messages, Memories, Settings)
export function getLocalUserData(userId) {
  return readJson(KEYS.dataPrefix + userId, {
    conversations: [],
    messagesByConv: {},
    memories: [],
    settings: {
      theme: 'dark',
      accent: 'cosmic',
      language: 'auto',
      voiceSettings: {
        voiceURI: '',
        voiceName: 'Fola',
        gender: 'any',
        lang: 'en-IN',
        rate: 1.0,
        pitch: 1.0,
        autoPlay: false,
        useServerTts: false,
        continuousMode: false,
      },
      aiPreferences: {
        defaultModel: 'gemini-helium',
        defaultPersonality: 'normal',
        customInstructions: '',
        creativity: 0.7,
        responseStyle: 'balanced',
      },
      notifications: true,
      saveHistory: true,
      memoryEnabled: true,
    },
  });
}

export function saveLocalUserData(userId, data) {
  writeJson(KEYS.dataPrefix + userId, data);
}
