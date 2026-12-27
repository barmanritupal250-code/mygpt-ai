import { env } from '../config/env.js';
import { getFirebaseAuth } from '../config/firebase.js';

export function isEmailAdmin(email, emailVerified) {
  if (!email || !emailVerified) return false;
  return env.adminEmails.includes(String(email).toLowerCase());
}

export async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Empty token.' });
  }

  const firebaseAuth = getFirebaseAuth();
  if (!firebaseAuth) {
    return res.status(503).json({
      error: 'Firebase Authentication is not configured on the server yet.',
      code: 'FIREBASE_NOT_CONFIGURED',
    });
  }

  try {
    const decoded = await firebaseAuth.verifyIdToken(token, true);
    const isAdmin = Boolean(decoded.admin) || isEmailAdmin(decoded.email, decoded.email_verified);
    req.user = {
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
      name: decoded.name || decoded.email?.split('@')[0] || 'User',
      picture: decoded.picture || '',
      isAdmin,
      token: decoded,
    };
    return next();
  } catch (err) {
    const code = err?.code || 'AUTH_INVALID';
    const message =
      code === 'auth/id-token-expired'
        ? 'Your session has expired. Please sign in again.'
        : code === 'auth/id-token-revoked'
          ? 'Your session has been revoked. Please sign in again.'
          : 'Invalid authentication token.';
    return res.status(401).json({ error: message, code });
  }
}

export function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (!req.user.isAdmin) {
    return res.status(403).json({
      error: 'Administrator privileges are required to access this resource.',
      code: 'FORBIDDEN',
    });
  }
  return next();
}
