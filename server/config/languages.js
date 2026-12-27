// Complete language catalog & Gemini TTS voices for MYGPT AI (talk in ANY language, ANY voice)

export const SUPPORTED_LANGUAGES = [
  { code: 'auto', name: 'Auto-Detect (Any Language)', native: 'Auto', speechLang: 'en-IN' },
  { code: 'en', name: 'English (India)', native: 'English', speechLang: 'en-IN' },
  { code: 'en-US', name: 'English (US)', native: 'English (US)', speechLang: 'en-US' },
  { code: 'en-GB', name: 'English (UK)', native: 'English (UK)', speechLang: 'en-GB' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', speechLang: 'hi-IN' },
  { code: 'as', name: 'Assamese', native: 'অসমীয়া', speechLang: 'as-IN' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', speechLang: 'bn-IN' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', speechLang: 'ta-IN' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', speechLang: 'te-IN' },
  { code: 'mr', name: 'Marathi', native: 'मराठी', speechLang: 'mr-IN' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', speechLang: 'gu-IN' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', speechLang: 'kn-IN' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം', speechLang: 'ml-IN' },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', speechLang: 'pa-IN' },
  { code: 'or', name: 'Odia', native: 'ଓଡ଼ିଆ', speechLang: 'or-IN' },
  { code: 'ur', name: 'Urdu', native: 'اردو', speechLang: 'ur-IN' },
  { code: 'ne', name: 'Nepali', native: 'नेपाली', speechLang: 'ne-NP' },
  { code: 'es', name: 'Spanish', native: 'Español', speechLang: 'es-ES' },
  { code: 'fr', name: 'French', native: 'Français', speechLang: 'fr-FR' },
  { code: 'de', name: 'German', native: 'Deutsch', speechLang: 'de-DE' },
  { code: 'pt', name: 'Portuguese', native: 'Português', speechLang: 'pt-BR' },
  { code: 'it', name: 'Italian', native: 'Italiano', speechLang: 'it-IT' },
  { code: 'ru', name: 'Russian', native: 'Русский', speechLang: 'ru-RU' },
  { code: 'ar', name: 'Arabic', native: 'العربية', speechLang: 'ar-SA' },
  { code: 'ja', name: 'Japanese', native: '日本語', speechLang: 'ja-JP' },
  { code: 'ko', name: 'Korean', native: '한국어', speechLang: 'ko-KR' },
  { code: 'zh', name: 'Chinese (Mandarin)', native: '中文', speechLang: 'zh-CN' },
  { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia', speechLang: 'id-ID' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', speechLang: 'tr-TR' },
];

export const GEMINI_TTS_VOICES = [
  { id: 'Fola', name: 'Fola (Default Neural)', gender: 'female', style: 'Warm & natural' },
  { id: 'Aoede', name: 'Aoede', gender: 'female', style: 'Breezy & expressive' },
  { id: 'Kore', name: 'Kore', gender: 'female', style: 'Firm & clear' },
  { id: 'Leda', name: 'Leda', gender: 'female', style: 'Youthful & bright' },
  { id: 'Zephyr', name: 'Zephyr', gender: 'female', style: 'Soft & calm' },
  { id: 'Charon', name: 'Charon', gender: 'male', style: 'Informative & steady' },
  { id: 'Fenrir', name: 'Fenrir', gender: 'male', style: 'Energetic & bold' },
  { id: 'Orus', name: 'Orus', gender: 'male', style: 'Deep & composed' },
  { id: 'Puck', name: 'Puck', gender: 'male', style: 'Upbeat & friendly' },
];

export function getLanguageName(code) {
  if (!code || code === 'auto') return 'auto';
  const exact = SUPPORTED_LANGUAGES.find((l) => l.code.toLowerCase() === String(code).toLowerCase());
  return exact ? `${exact.name} (${exact.native})` : String(code);
}
