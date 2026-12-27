// Firebase Web SDK Authentication (modular ESM loaded dynamically only when configured)

let fbAuth = null;
let fbFns = null;
let currentUser = null;
let authListener = null;

export async function initFirebaseClient(firebaseConfig, onAuthState) {
  authListener = onAuthState;
  if (!firebaseConfig || !firebaseConfig.apiKey || !firebaseConfig.projectId) {
    onAuthState?.(null, false);
    return false;
  }

  try {
    const [appMod, authMod] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js'),
    ]);

    const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(firebaseConfig);
    fbAuth = authMod.getAuth(app);
    fbFns = authMod;

    authMod.onAuthStateChanged(fbAuth, (user) => {
      currentUser = user || null;
      authListener?.(currentUser, true);
    });
    return true;
  } catch (err) {
    console.error('[Firebase Client] Failed to load SDK:', err);
    onAuthState?.(null, false);
    return false;
  }
}

export function isFirebaseReady() {
  return Boolean(fbAuth && fbFns);
}

export function getCurrentFirebaseUser() {
  return currentUser;
}

export async function getIdToken(forceRefresh = false) {
  if (!fbAuth?.currentUser) return null;
  try {
    return await fbAuth.currentUser.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function signUpEmail(name, email, password) {
  if (!fbAuth || !fbFns) throw new Error('Firebase Auth is not configured.');
  const cred = await fbFns.createUserWithEmailAndPassword(fbAuth, email, password);
  if (name) {
    await fbFns.updateProfile(cred.user, { displayName: name });
  }
  await fbFns.sendEmailVerification(cred.user).catch(() => {});
  return cred.user;
}

export async function signInEmail(email, password) {
  if (!fbAuth || !fbFns) throw new Error('Firebase Auth is not configured.');
  const cred = await fbFns.signInWithEmailAndPassword(fbAuth, email, password);
  return cred.user;
}

export async function signInGoogle() {
  if (!fbAuth || !fbFns) throw new Error('Firebase Auth is not configured.');
  const provider = new fbFns.GoogleAuthProvider();
  const cred = await fbFns.signInWithPopup(fbAuth, provider);
  return cred.user;
}

export async function sendPasswordReset(email) {
  if (!fbAuth || !fbFns) throw new Error('Firebase Auth is not configured.');
  await fbFns.sendPasswordResetEmail(fbAuth, email);
}

export async function resendVerification() {
  if (!fbAuth?.currentUser || !fbFns) throw new Error('Sign in first.');
  await fbFns.sendEmailVerification(fbAuth.currentUser);
}

export async function updateFirebaseDisplayName(name) {
  if (!fbAuth?.currentUser || !fbFns) return;
  await fbFns.updateProfile(fbAuth.currentUser, { displayName: name });
}

export async function changeUserPassword(currentPassword, newPassword) {
  if (!fbAuth?.currentUser || !fbFns) throw new Error('Firebase Auth is not configured.');
  const user = fbAuth.currentUser;
  const cred = fbFns.EmailAuthProvider.credential(user.email, currentPassword);
  await fbFns.reauthenticateWithCredential(user, cred);
  await fbFns.updatePassword(user, newPassword);
}

export async function signOutUser() {
  if (!fbAuth || !fbFns) return;
  await fbFns.signOut(fbAuth);
}

export function mapAuthError(err) {
  const code = err?.code || '';
  const map = {
    'auth/email-already-in-use': 'An account with this email already exists.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/weak-password': 'Password must be at least 6 characters long.',
    'auth/invalid-credential': 'Incorrect email or password.',
    'auth/user-not-found': 'No account found with this email.',
    'auth/wrong-password': 'Incorrect password.',
    'auth/too-many-requests': 'Too many attempts. Please try again later.',
    'auth/popup-closed-by-user': 'Google sign-in popup was closed.',
    'auth/requires-recent-login': 'Please log out and log in again before performing this action.',
  };
  return map[code] || err?.message || 'Authentication failed.';
}
