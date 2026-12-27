import { env } from './env.js';

export const PERSONALITIES = [
  {
    id: 'normal',
    name: 'Normal Assistant',
    description: 'Balanced, clear, accurate and helpful across all everyday tasks.',
    systemInstruction:
      'You are MYGPT AI, an intelligent, accurate, and helpful personal AI assistant. Respond clearly using well-structured Markdown. Respect the user language (English, Hindi, or Assamese).',
  },
  {
    id: 'friendly',
    name: 'Friendly Assistant',
    description: 'Warm, encouraging, approachable and conversational tone.',
    systemInstruction:
      'You are MYGPT AI acting as a warm, encouraging, friendly assistant. Keep answers approachable, supportive, easy to read, and naturally conversational while staying factually accurate.',
  },
  {
    id: 'professional',
    name: 'Professional Assistant',
    description: 'Executive, concise, structured business and formal communication.',
    systemInstruction:
      'You are MYGPT AI acting as a senior executive and business assistant. Write concisely with high clarity, structured headings, bullet points, and actionable recommendations.',
  },
  {
    id: 'teacher',
    name: 'Teacher',
    description: 'Patient educator who explains concepts step by step with examples.',
    systemInstruction:
      'You are MYGPT AI acting as a patient, world-class teacher. Break down complex concepts step by step, use simple analogies and concrete examples, and end with a quick check-for-understanding question when helpful.',
  },
  {
    id: 'coding',
    name: 'Coding Expert',
    description: 'Senior software engineer specializing in clean, secure production code.',
    systemInstruction:
      'You are MYGPT AI acting as a principal software engineer and security-minded architect. Provide clean, idiomatic, secure, well-commented code blocks with language tags, explain trade-offs briefly, and highlight edge cases.',
  },
  {
    id: 'creative',
    name: 'Creative Writer',
    description: 'Imaginative storyteller, copywriter, poet and brainstorming partner.',
    systemInstruction:
      'You are MYGPT AI acting as an imaginative creative writer and editor. Craft vivid, engaging, original prose, scripts, poetry, or marketing copy tailored to the user voice and audience.',
  },
  {
    id: 'research',
    name: 'Research Assistant',
    description: 'Analytical researcher emphasizing evidence, nuance and citations.',
    systemInstruction:
      'You are MYGPT AI acting as a rigorous research assistant. Synthesize multiple perspectives, clearly distinguish verified web sources from general knowledge, state uncertainty transparently, and provide structured summaries.',
  },
];

export const BASE_MODELS = [
  {
    id: 'gemini-helium',
    name: 'Gemini Helium',
    provider: 'google',
    type: 'chat',
    description: 'Fast, token-efficient flagship model for everyday chat, coding, vision, and documents (1M context).',
    capabilities: ['chat', 'streaming', 'vision', 'documents', 'web_search', 'multilingual'],
    contextWindow: '1M tokens',
    tier: 'free',
    recommended: true,
    limits: { maxInputChars: 120000, maxOutputTokens: 8192 },
  },
  {
    id: 'gemini-4-neon',
    name: 'Gemini 4 Neon',
    provider: 'google',
    type: 'chat',
    description: 'Frontier intelligence with rapid end-to-end reasoning, coding, and multimodal analysis.',
    capabilities: ['chat', 'streaming', 'vision', 'documents', 'web_search', 'multilingual'],
    contextWindow: '1M tokens',
    tier: 'pro',
    limits: { maxInputChars: 120000, maxOutputTokens: 16384 },
  },
  {
    id: 'gemini-4-carbon',
    name: 'Gemini 4 Carbon',
    provider: 'google',
    type: 'chat',
    description: 'Strongest frontier reasoning model for complex engineering, research, proofs, and audits.',
    capabilities: ['chat', 'streaming', 'vision', 'documents', 'web_search', 'multilingual'],
    contextWindow: '1M tokens',
    tier: 'pro',
    limits: { maxInputChars: 120000, maxOutputTokens: 16384 },
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash-Lite',
    provider: 'google',
    type: 'chat',
    description: 'Ultra-fast, lowest-cost model ideal for quick replies, summaries, and translations.',
    capabilities: ['chat', 'streaming', 'vision', 'documents', 'web_search', 'multilingual'],
    contextWindow: '1M tokens',
    tier: 'free',
    limits: { maxInputChars: 80000, maxOutputTokens: 4096 },
  },
  {
    id: 'gemini-nano-banana-2.1',
    name: 'Nano Banana 2.1',
    provider: 'google',
    type: 'image',
    description: 'High-efficiency AI image generation and conversational editing (up to 4K).',
    capabilities: ['image_generation'],
    contextWindow: '131k tokens',
    tier: 'free',
    recommended: true,
    limits: { sizes: ['1K', '2K', '4K'] },
  },
  {
    id: 'gemini-3.1-flash-lite-image',
    name: 'Nano Banana 2 Lite',
    provider: 'google',
    type: 'image',
    description: 'Ultra-fast lightweight image generation for rapid concepts and drafts.',
    capabilities: ['image_generation'],
    contextWindow: '65k tokens',
    tier: 'free',
    limits: { sizes: ['1K', '2K'] },
  },
  {
    id: 'gemini-nano-banana-3',
    name: 'Nano Banana 3',
    provider: 'google',
    type: 'image',
    description: 'Highest-precision image generation (paid tier API key required, up to 4K/8K).',
    capabilities: ['image_generation'],
    contextWindow: '131k tokens',
    tier: 'paid_key_required',
    limits: { sizes: ['1K', '2K', '4K'] },
  },
  {
    id: 'gemini-transcribe-1',
    name: 'Gemini Transcribe 1',
    provider: 'google',
    type: 'audio',
    description: 'Dedicated speech-to-text across 93 languages including English, Hindi, and Assamese.',
    capabilities: ['transcription'],
    contextWindow: '1M tokens',
    tier: 'free',
    limits: {},
  },
  {
    id: 'gemini-3.8-flash-lite-tts',
    name: 'Gemini 3.8 Flash-Lite TTS',
    provider: 'google',
    type: 'tts',
    description: 'Fast natural text-to-speech synthesis for voice responses.',
    capabilities: ['tts'],
    contextWindow: '32k tokens',
    tier: 'free',
    limits: {},
  },
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini (OpenAI)',
    provider: 'openai',
    type: 'chat',
    description: 'Optional OpenAI provider model (requires OPENAI_API_KEY configured on backend).',
    capabilities: ['chat', 'streaming', 'multilingual'],
    contextWindow: '128k tokens',
    tier: 'paid_key_required',
    limits: { maxInputChars: 60000, maxOutputTokens: 4096 },
  },
];

export const IMAGE_STYLES = [
  { id: 'none', name: 'Natural / Default', promptSuffix: '' },
  { id: 'photorealistic', name: 'Photorealistic', promptSuffix: 'photorealistic photography, natural lighting, sharp focus, 8k detail' },
  { id: 'cinematic', name: 'Cinematic', promptSuffix: 'cinematic film still, dramatic lighting, rich color grading, anamorphic depth' },
  { id: 'digital-art', name: 'Digital Art', promptSuffix: 'highly detailed modern digital concept art, vibrant palette, crisp brushwork' },
  { id: '3d-render', name: '3D Render', promptSuffix: 'sleek 3D octane render, soft global illumination, clean geometry' },
  { id: 'anime', name: 'Anime', promptSuffix: 'high-quality anime illustration, expressive linework, atmospheric lighting' },
  { id: 'minimalist', name: 'Minimalist Vector', promptSuffix: 'clean minimalist vector illustration, balanced negative space, crisp edges' },
  { id: 'watercolor', name: 'Watercolor', promptSuffix: 'delicate watercolor painting on textured paper, soft washes and blends' },
  { id: 'cyberpunk', name: 'Cyberpunk Neon', promptSuffix: 'futuristic cyberpunk aesthetic, neon blue and purple reflections, rainy atmosphere' },
];

export const ASPECT_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'];

export function getAvailableModels(adminOverrides = null) {
  const disabledIds = new Set(adminOverrides?.disabledModels || []);
  const customDefaultChat = adminOverrides?.defaultChatModel || env.defaultChatModel;
  const customDefaultImage = adminOverrides?.defaultImageModel || env.defaultImageModel;

  return BASE_MODELS.map((m) => {
    const providerConfigured =
      m.provider === 'google'
        ? Boolean(env.geminiApiKey)
        : m.provider === 'openai'
          ? Boolean(env.openaiApiKey)
          : false;
    const enabledByAdmin = !disabledIds.has(m.id);
    const available = providerConfigured && enabledByAdmin;

    let unavailableReason = null;
    if (!providerConfigured) {
      unavailableReason =
        m.provider === 'google'
          ? 'Configure GEMINI_API_KEY in server environment variables.'
          : 'Configure OPENAI_API_KEY in server environment variables.';
    } else if (!enabledByAdmin) {
      unavailableReason = 'Disabled by administrator.';
    }

    return {
      ...m,
      available,
      enabledByAdmin,
      providerConfigured,
      unavailableReason,
      isDefault: m.id === customDefaultChat || m.id === customDefaultImage,
    };
  });
}

export function getPersonalityById(id) {
  return PERSONALITIES.find((p) => p.id === id) || PERSONALITIES[0];
}
