# Testing Guide

## 1. Automated Tests

Run the built-in Node.js test suite:

```bash
npm test
```

What automated tests verify:
- `/api/health` returns healthy status without exposing secrets
- `/api/config` accurately reports model availability based on configured keys
- All 14+ protected REST endpoints strictly return `401` without a valid Firebase Bearer token
- CSP and `X-Content-Type-Options: nosniff` security headers are enforced
- Filename sanitization and file magic-byte validation reject disguised executables/corrupt files
- Prompt builder injects personality, language (English/Hindi/Assamese), approved memories, and web search context
- Security rules exist and contain no open `allow ...: if true;` clauses

## 2. Manual End-to-End Verification Checklist

Once `.env` is configured with `GEMINI_API_KEY` and Firebase credentials:

1. **Splash & Onboarding**: Clear `localStorage`, load `/`, verify Splash → 3 Onboarding pages → Skip/Next/Get Started → Auth screen.
2. **Auth**: Sign up with Email/Password (check verification email), log out, test Forgot Password, log in, test Google Sign-In.
3. **Chat Streaming**: Send prompts in English, Hindi, and Assamese. Verify live streaming tokens, Markdown rendering, syntax-highlighted code blocks, Copy button, Stop button, Edit prompt, Regenerate, Share.
4. **Personalities & Memory**: Switch to Teacher / Coding Expert, add a Memory in AI Memory, confirm it subtly guides responses. Edit and delete memory.
5. **Web Search**: Toggle Search pill, ask about a recent event, confirm verified citation chips render separately with clickable `https://` links.
6. **Voice Mode**: Open Voice Orb overlay, grant microphone permission on prompt, speak a question, verify transcript + spoken reply + pause/stop controls.
7. **Image Understanding**: Upload a photo/diagram/screenshot via `+` menu or Camera, ask for OCR/explanation.
8. **Image Studio**: Generate an image with style + aspect ratio, download PNG, verify history card and delete.
9. **Documents**: Upload PDF, TXT, and DOCX. Click Summarize / Key Points / Explain Simply / Generate Notes. Try uploading a `.exe` renamed to `.pdf` — confirm rejection!
10. **Settings & Theme**: Test Dark / Light / System themes, all 5 accent colors, switch UI language to Hindi and Assamese, test voice speed & privacy toggles.
11. **History & Archive**: Search, pin, move to folder, rename, archive, restore, delete.
12. **Admin Dashboard**: Sign in with an `ADMIN_EMAILS` account, verify `/api/admin/overview` loads. Sign in with a normal user — verify `403 Forbidden`.
13. **Mobile Responsiveness**: Test at `360px` (Android portrait), `768px` (tablet), and `1440px` (desktop). Verify sidebar drawer and bottom navigation bar.
14. **Account Deletion**: Test deleting a test user from Profile → verify Firestore docs and Firebase Auth user are removed.
