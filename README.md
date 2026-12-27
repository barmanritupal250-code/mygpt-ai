# MYGPT AI – Advanced Personal AI Assistant

A full-stack, mobile-first AI assistant built with **HTML5 / CSS3 / Vanilla ES Modules**, **Node.js / Express**, **Firebase (Auth, Firestore, Storage)**, and the **Google Gemini API (`@google/genai` >= 3.8.0)** with optional OpenAI-compatible provider support.

## Highlights

- **Splash Screen & 3-Page Onboarding** (Skip / Next / Back / Get Started)
- **Full Firebase Authentication** (Email/Password signup, Login, Google Sign-In, Forgot Password, Email Verification, Logout, Change Password, Cascading Account Deletion)
- **Reference-Inspired Modern UI**: Dark navy cosmic theme with cyan/blue/purple/magenta gradient accents, glowing composer bar, Light/Dark/System themes, 5 accent palettes, desktop sidebar, and mobile bottom navigation
- **Real AI Streaming Chat** (SSE): Gemini Helium, Gemini 4 Neon, Gemini 4 Carbon, Gemini 3.5 Flash-Lite, and optional GPT-4o Mini — zero hardcoded AI replies
- **Multilingual**: Full UI + AI prompt support for **English**, **Hindi (हिन्दी)**, and **Assamese (অসমীয়া)**
- **7 AI Personalities + Custom Instructions**
- **Voice Assistant**: Cosmic animated orb conversation mode, explicit microphone permission, STT, TTS (play/pause/stop, speed, voice & male/female picker, Hindi/English/Assamese), plus optional Gemini neural TTS/transcribe endpoints
- **Image Understanding**: Upload or capture photo via camera for OCR, object/diagram explanation, and screenshot reading
- **Real AI Image Studio**: Gemini Nano Banana 2.1, Nano Banana 2 Lite, and Nano Banana 3 (paid key) with styles, aspect ratios, downloads, and generation history
- **Document Assistant**: Securely parse and analyze **PDF**, **TXT**, and **DOCX** files with magic-byte verification
- **Live Web Search Grounding**: Native Gemini `google_search` tool (plus optional Tavily/Brave fallback) with inline verified source citations
- **AI Memory Manager**, **Chat History & Archive**, **Profile & Usage Quotas**, **Complete Settings**, **AI Model Availability View**, and **Server-Protected Admin Dashboard**

## Quick Start

```bash
cd mygpt-ai
npm install
cp .env.example .env
# Fill in GEMINI_API_KEY and Firebase variables in .env
npm start
```

Open `http://localhost:3000`.

## Project Documentation

- [Installation & API Keys Guide](docs/INSTALLATION.md)
- [Firebase Setup & Security Rules Guide](docs/FIREBASE_SETUP.md)
- [Testing Guide](docs/TESTING.md)
- [Android APK Conversion Guide](docs/ANDROID_APK.md)
