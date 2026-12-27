import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getFirebaseAuth } from '../config/firebase.js';
import { ensureUserProfile, getUserSettings, deleteAllUserData, logServerError } from '../services/db.js';
import { getUserLimits } from '../services/usage.js';

const router = Router();

router.post('/session', requireAuth, async (req, res) => {
  try {
    const profile = await ensureUserProfile(req.user);
    const [settings, limits] = await Promise.all([
      getUserSettings(req.user.uid),
      getUserLimits(req.user.uid),
    ]);
    res.json({
      user: {
        ...profile,
        isAdmin: req.user.isAdmin,
      },
      settings,
      limits,
    });
  } catch (err) {
    await logServerError({ route: '/api/auth/session', message: err.message, code: err.code, userId: req.user?.uid });
    res.status(err.status || 500).json({ error: err.message || 'Failed to establish session.' });
  }
});

router.delete('/account', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    await deleteAllUserData(uid);
    const auth = getFirebaseAuth();
    if (auth) {
      await auth.deleteUser(uid);
    }
    res.json({ deleted: true, message: 'Your account and all associated data have been permanently deleted.' });
  } catch (err) {
    await logServerError({ route: '/api/auth/account', message: err.message, code: err.code, userId: req.user?.uid });
    res.status(err.status || 500).json({ error: err.message || 'Failed to delete account.' });
  }
});

export default router;
