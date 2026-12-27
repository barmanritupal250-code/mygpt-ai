// Voice Assistant: Supports ALL device/browser voices + Gemini neural TTS voices
// Supports 28+ languages (auto-detect, English, Hindi, Assamese, Bengali, Tamil, Telugu, Spanish, Arabic, etc.)
// Requests microphone permission ONLY when user explicitly activates voice.

import { apiRequest } from './api.js';

let recognition = null;
let currentAudioEl = null;
let isListening = false;
let voicesCache = [];
const voiceListeners = new Set();

export function onVoicesUpdated(cb) {
  voiceListeners.add(cb);
  return () => voiceListeners.delete(cb);
}

function refreshVoicesCache() {
  if (!('speechSynthesis' in window)) return [];
  const v = window.speechSynthesis.getVoices() || [];
  if (v.length) {
    voicesCache = v;
    voiceListeners.forEach((cb) => {
      try { cb(v); } catch {}
    });
  }
  return voicesCache;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoicesCache();
  window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoicesCache);
}

export function listVoices() {
  const v = refreshVoicesCache();
  return v.length ? v : voicesCache;
}

export function pickVoice(voices, { voiceURI, gender = 'any', lang = 'en-IN' } = {}) {
  if (!voices.length) return null;
  if (voiceURI) {
    const exact = voices.find((v) => v.voiceURI === voiceURI);
    if (exact) return exact;
  }
  const langPrefix = String(lang || 'en').slice(0, 2).toLowerCase();
  let pool = lang === 'auto' ? voices : voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
  if (!pool.length) pool = voices;

  if (gender === 'female') {
    const f = pool.find((v) => /female|woman|zira|heera|kalpana|swara|samantha|victoria|karen|veena|lekha|priya|aditi|tessa|monica|amelie|katja/i.test(v.name));
    if (f) return f;
  } else if (gender === 'male') {
    const m = pool.find((v) => /male|man|david|mark|ravi|madhur|daniel|alex|rishi|prabhat|neerja|jorge|thomas|hans|arthur/i.test(v.name));
    if (m) return m;
  }
  return pool[0] || voices[0];
}

export function stopSpeaking() {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  if (currentAudioEl) {
    currentAudioEl.pause();
    currentAudioEl.currentTime = 0;
    currentAudioEl = null;
  }
}

export function pauseOrResumeSpeaking() {
  if (currentAudioEl) {
    if (currentAudioEl.paused) currentAudioEl.play().catch(() => {});
    else currentAudioEl.pause();
    return;
  }
  if ('speechSynthesis' in window) {
    if (window.speechSynthesis.paused) window.speechSynthesis.resume();
    else if (window.speechSynthesis.speaking) window.speechSynthesis.pause();
  }
}

export async function speakText(text, voiceSettings = {}, { onStart, onEnd } = {}) {
  stopSpeaking();
  const clean = String(text || '')
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/[#*_`>]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
  if (!clean) {
    onEnd?.();
    return;
  }

  // Optional neural Gemini TTS when enabled & server connected
  if (voiceSettings.useServerTts) {
    try {
      onStart?.();
      const resp = await apiRequest('/api/voice/tts', {
        method: 'POST',
        body: {
          text: clean.slice(0, 3200),
          voiceName: voiceSettings.voiceName || 'Fola',
        },
      });
      if (resp?.audio?.base64Data || resp?.audio?.data) {
        const b64 = resp.audio.base64Data || resp.audio.data;
        const mime = resp.audio.mimeType || resp.audio.mime_type || 'audio/wav';
        const audio = new Audio(`data:${mime};base64,${b64}`);
        audio.playbackRate = Math.min(2, Math.max(0.5, Number(voiceSettings.rate || 1.0)));
        currentAudioEl = audio;
        audio.onended = () => {
          currentAudioEl = null;
          onEnd?.();
        };
        audio.onerror = () => {
          currentAudioEl = null;
          onEnd?.();
        };
        await audio.play();
        return;
      }
    } catch {
      // Seamlessly fall back to device/browser speechSynthesis
    }
  }

  if (!('speechSynthesis' in window)) {
    onEnd?.();
    return;
  }

  const utter = new SpeechSynthesisUtterance(clean.slice(0, 4000));
  const voices = listVoices();
  const selected = pickVoice(voices, voiceSettings);
  if (selected) utter.voice = selected;
  utter.lang = voiceSettings.lang && voiceSettings.lang !== 'auto' ? voiceSettings.lang : selected?.lang || 'en-IN';
  utter.rate = Math.min(2, Math.max(0.5, Number(voiceSettings.rate || 1.0)));
  utter.pitch = Math.min(2, Math.max(0.5, Number(voiceSettings.pitch || 1.0)));
  utter.onstart = () => onStart?.();
  utter.onend = () => onEnd?.();
  utter.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utter);
}

export function isSpeechRecognitionSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function getListeningState() {
  return isListening;
}

export function stopListening() {
  isListening = false;
  if (recognition) {
    try {
      recognition.stop();
    } catch {}
    recognition = null;
  }
}

export async function startListening({ lang = 'en-IN', onResult, onFinal, onError, onStateChange } = {}) {
  stopListening();
  stopSpeaking();

  // Request microphone permission ONLY when user explicitly activates voice
  if (navigator.mediaDevices?.getUserMedia) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      onError?.('Microphone permission denied. Please allow microphone access to use voice features.');
      return;
    }
  }

  if (!isSpeechRecognitionSupported()) {
    onError?.('Voice typing requires Chrome, Edge, or Android System WebView with Google Speech Services.');
    return;
  }

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SpeechRec();
  recognition.lang = lang && lang !== 'auto' ? lang : navigator.language || 'en-IN';
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.continuous = false;

  let finalTranscript = '';

  recognition.onstart = () => {
    isListening = true;
    onStateChange?.('listening');
  };

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const part = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalTranscript += part + ' ';
      else interim += part;
    }
    onResult?.((finalTranscript + interim).trim());
  };

  recognition.onerror = (event) => {
    isListening = false;
    onStateChange?.('idle');
    if (event.error !== 'no-speech' && event.error !== 'aborted') {
      onError?.(`Voice recognition error: ${event.error}`);
    }
  };

  recognition.onend = () => {
    isListening = false;
    onStateChange?.('idle');
    const txt = finalTranscript.trim();
    if (txt) onFinal?.(txt);
  };

  recognition.start();
}
