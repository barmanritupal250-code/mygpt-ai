# Firebase Setup Guide

## 1. Create a Firebase Project

1. Go to the [Firebase Console](https://console.firebase.google.com/).
2. Click **Add project** and follow the wizard.

## 2. Enable Firebase Authentication

1. Open **Build → Authentication → Get started**.
2. Under **Sign-in method**, enable:
   - **Email/Password**
   - **Google** (optional — pick a support email)
3. Under **Settings → Authorized domains**, add `localhost` and your production domain.

## 3. Create Cloud Firestore Database

1. Open **Build → Firestore Database → Create database**.
2. Choose your nearest region (e.g., `asia-south1` for India).
3. Start in **Production mode** — then deploy our hardened rules (`firestore.rules`).

## 4. Enable Firebase Storage (Optional, for Generated Image Persistence)

1. Open **Build → Storage → Get started**.
2. Deploy `storage.rules` so users can only access their own uploads and images.
   *(If Storage is not enabled, generated images still return inline to the browser for immediate preview and download.)*

## 5. Get Public Web App Config (`FIREBASE_WEB_*`)

1. Go to **Project Settings → General → Your apps → Web (`</>`)**.
2. Register app name `MYGPT AI`.
3. Copy values into `.env`:
   - `FIREBASE_WEB_API_KEY`
   - `FIREBASE_WEB_AUTH_DOMAIN`
   - `FIREBASE_WEB_PROJECT_ID`
   - `FIREBASE_WEB_STORAGE_BUCKET`
   - `FIREBASE_WEB_MESSAGING_SENDER_ID`
   - `FIREBASE_WEB_APP_ID`

## 6. Generate Admin SDK Credentials (Server-Side Only!)

1. Go to **Project Settings → Service accounts → Generate new private key**.
2. Save the downloaded JSON file safely **outside** Git (never commit it!).
3. Set in `.env`:
   - `FIREBASE_SERVICE_ACCOUNT_PATH=./service-account.json`
   - OR paste minified JSON into `FIREBASE_SERVICE_ACCOUNT_JSON` (best for Cloud Run/Render/Railway)
   - OR set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`.

## 7. Deploy Security Rules & Indexes

Using the Firebase CLI:

```bash
npx firebase-tools@latest login
npx firebase-tools@latest use <YOUR_PROJECT_ID>
npx firebase-tools@latest deploy --only firestore:rules,firestore:indexes,storage
```

Our rules enforce:
- Strict user isolation across `users`, `conversations`, `messages`, `memories`, `userSettings`, `usage`, `generatedImages`
- Server-only writes on `usage`, `generatedImages`, `errorLogs`, `adminConfig`
- Role/plan/counter immutability (no privilege escalation or quota tampering)
- Explicit schema & size validation on all writable fields
- Default deny on every unspecified path
