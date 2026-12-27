import { Router } from 'express';
import { env, getConfigStatus } from '../config/env.js';
import { PERSONALITIES, IMAGE_STYLES, ASPECT_RATIOS, getAvailableModels } from '../config/models.js';
import { SUPPORTED_LANGUAGES, GEMINI_TTS_VOICES } from '../config/languages.js';
import { getAdminConfig } from '../services/db.js';

const router = Router();

router.get('/', async (_req, res) => {
  const status = getConfigStatus();
  const adminCfg = await getAdminConfig().catch(() => null);
  const models = getAvailableModels(adminCfg);
  const features = {
    voiceMode: true,
    webSearch: status.webSearchConfigured && adminCfg?.features?.webSearch !== false,
    imageGeneration: status.geminiConfigured && adminCfg?.features?.imageGeneration !== false,
    documentAssistant: status.geminiConfigured && adminCfg?.features?.documentAssistant !== false,
    memories: adminCfg?.features?.memories !== false,
    googleLogin: status.firebaseWebConfigured && adminCfg?.features?.googleLogin !== false,
    signupEnabled: adminCfg?.features?.signupEnabled !== false,
  };

  res.json({
    appName: 'MYGPT AI',
    version: '1.1.0',
    status,
    // Strictly public Firebase Web SDK config (never server credentials!)
    firebaseWebConfig: status.firebaseWebConfigured ? env.firebaseWebConfig : null,
    models,
    personalities: PERSONALITIES,
    imageStyles: IMAGE_STYLES,
    aspectRatios: ASPECT_RATIOS,
    languages: SUPPORTED_LANGUAGES,
    ttsVoices: GEMINI_TTS_VOICES,
    features,
    limits: {
      maxFileSizeMb: env.limits.maxFileSizeMb,
      maxImageSizeMb: env.limits.maxImageSizeMb,
      dailyRequestsFree: adminCfg?.limits?.dailyRequestsFree || env.limits.dailyRequestsFree,
      dailyImagesFree: adminCfg?.limits?.dailyImagesFree || env.limits.dailyImagesFree,
    },
  });
});

export default router;
