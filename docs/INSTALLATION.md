# Installation & Configuration Guide

## 1. Prerequisites

- **Node.js** 20+ (22 LTS recommended)
- **npm** 10+
- A **Google AI Studio** API key (`GEMINI_API_KEY`) — [get one here](https://aistudio.google.com/apikey)
- A **Firebase** project (free Spark plan works for Auth + Firestore)

## 2. Install Dependencies

```bash
cd mygpt-ai
npm install
```

## 3. Configure Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

### API Keys: Free vs Paid Breakdown

| Feature | Env Variable | Free Tier Available? |
|---|---|---|
| Chat streaming, vision, PDF/DOCX, auto-titles (`gemini-helium`, `gemini-3.5-flash-lite`) | `GEMINI_API_KEY` | Yes (rate-limited free tier on Google AI Studio) |
| Live Web Search grounding | `GEMINI_API_KEY` (native `google_search`) | Yes / subject to Gemini quota |
| Optional backup external search | `TAVILY_API_KEY` or `BRAVE_SEARCH_API_KEY` | Free tier / paid plans |
| Image Generation (`gemini-nano-banana-2.1`, `gemini-3.1-flash-lite-image`) | `GEMINI_API_KEY` | Check current AI Studio quota |
| High-precision Image Gen (`gemini-nano-banana-3`) | `GEMINI_API_KEY` | **Paid tier only** |
| Optional OpenAI model (`gpt-4o-mini`) | `OPENAI_API_KEY` | **Paid API** (leave blank if unused) |
| Firebase Auth + Firestore | `FIREBASE_*` | Free Spark plan available |
| Firebase Storage (persistent generated images) | `FIREBASE_STORAGE_BUCKET` | Free tier / Blaze required in some regions |

> **Security:** All API keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `FIREBASE_PRIVATE_KEY`, etc.) remain strictly server-side in `.env`. Only the public Firebase Web SDK configuration (`FIREBASE_WEB_*`) is served to the browser via `/api/config`.

### Admin Access Setup

To grant Admin Dashboard access, set `ADMIN_EMAILS` in `.env` (comma-separated, email MUST be verified in Firebase Auth):

```env
ADMIN_EMAILS=you@yourdomain.com
```

Alternatively, assign the Firebase custom claim `{ admin: true }` using the Firebase Admin SDK:

```js
await admin.auth().setCustomUserClaims(uid, { admin: true });
```

## 4. Run Locally

```bash
npm run dev    # Auto-restart on changes
# or
npm start      # Production mode
```

Visit `http://localhost:3000`.
Check server configuration status anytime at `GET http://localhost:3000/api/health`.

## 5. Production Deployment

You can deploy MYGPT AI to **Google Cloud Run**, **Render**, **Railway**, or a **VPS**:

1. Set `NODE_ENV=production`, `TRUST_PROXY=true`, and `APP_ORIGIN=https://your-domain.com`.
2. Supply all secrets via your platform's secret/environment manager (use `FIREBASE_SERVICE_ACCOUNT_JSON` instead of a local JSON file path).
3. Run `npm start`.
4. Add your deployed domain to **Firebase Console → Authentication → Settings → Authorized domains**.
