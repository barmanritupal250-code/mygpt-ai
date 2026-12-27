# Android APK Conversion Guide

MYGPT AI is mobile-first and PWA-ready (`manifest.json` + `sw.js`). You can package it into an installable Android APK using **Capacitor** (recommended for full native camera/microphone permissions) or **Bubblewrap / TWA** (for a lightweight Play Store wrapper).

## Option 1: Capacitor (Recommended APK Build)

### 1. Deploy Your Backend First
Android APKs connect to your live HTTPS backend API (never put `GEMINI_API_KEY` inside the APK!). Deploy your Node.js server to Cloud Run, Render, or Railway so you have `https://your-mygpt-api.com`.

### 2. Initialize Capacitor

```bash
cd mygpt-ai
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "MYGPT AI" "com.mygptai.app" --web-dir public
```

### 3. Configure `capacitor.config.json`

Point the WebView to your deployed HTTPS server URL (so `/api/*` requests and Firebase Auth work seamlessly):

```json
{
  "appId": "com.mygptai.app",
  "appName": "MYGPT AI",
  "webDir": "public",
  "server": {
    "url": "https://your-mygpt-api.com",
    "cleartext": false
  },
  "android": {
    "allowMixedContent": false
  }
}
```

### 4. Add Android Platform & Permissions

```bash
npx cap add android
```

Open `android/app/src/main/AndroidManifest.xml` and ensure these permissions are present inside `<manifest>`:

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
```

### 5. Build the APK

In Android Studio:

```bash
npx cap open android
```

Then choose **Build → Build Bundle(s) / APK(s) → Build APK(s)** (or **Generate Signed Bundle / APK** for Play Store release).

Or via Gradle CLI:

```bash
cd android
./gradlew assembleDebug
# APK output: android/app/build/outputs/apk/debug/app-debug.apk
```

---

## Option 2: Trusted Web Activity (TWA / PWABuilder)

1. Deploy MYGPT AI over HTTPS.
2. Visit [PWABuilder.com](https://www.pwabuilder.com/) and enter your live URL.
3. Click **Package for Stores → Android** to generate a signed APK/AAB.
4. Or use Google's **Bubblewrap CLI**:

```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest=https://your-mygpt-api.com/manifest.json
bubblewrap build
```
