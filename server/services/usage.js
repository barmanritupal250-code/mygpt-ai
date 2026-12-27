import { env } from '../config/env.js';
import { getAdminConfig, getTodayUsage, getUserProfile } from './db.js';

export async function getUserLimits(userId) {
  const [profile, adminCfg] = await Promise.all([
    getUserProfile(userId).catch(() => null),
    getAdminConfig().catch(() => null),
  ]);
  const isPro = profile?.plan === 'pro';
  const custom = adminCfg?.limits || {};

  return {
    plan: isPro ? 'pro' : 'free',
    dailyRequests: Number(isPro ? (custom.dailyRequestsPro || env.limits.dailyRequestsPro) : (custom.dailyRequestsFree || env.limits.dailyRequestsFree)),
    dailyTokens: Number(isPro ? (custom.dailyTokensPro || env.limits.dailyTokensPro) : (custom.dailyTokensFree || env.limits.dailyTokensFree)),
    dailyImages: Number(isPro ? (custom.dailyImagesPro || env.limits.dailyImagesPro) : (custom.dailyImagesFree || env.limits.dailyImagesFree)),
    maxFileSizeMb: Number(custom.maxFileSizeMb || env.limits.maxFileSizeMb),
    maxImageSizeMb: Number(custom.maxImageSizeMb || env.limits.maxImageSizeMb),
  };
}

export async function checkQuota(userId, kind = 'chat') {
  const [usage, limits] = await Promise.all([getTodayUsage(userId), getUserLimits(userId)]);

  if (kind === 'image') {
    if (usage.imageCount >= limits.dailyImages) {
      return {
        allowed: false,
        reason: `You've reached your daily limit of ${limits.dailyImages} generated images on the ${limits.plan} plan. Your quota resets at midnight UTC.`,
        usage,
        limits,
      };
    }
    return { allowed: true, usage, limits };
  }

  if (usage.requestCount >= limits.dailyRequests) {
    return {
      allowed: false,
      reason: `You've reached your daily limit of ${limits.dailyRequests} AI requests on the ${limits.plan} plan. Your quota resets at midnight UTC.`,
      usage,
      limits,
    };
  }

  if (usage.tokenUsage >= limits.dailyTokens) {
    return {
      allowed: false,
      reason: `You've reached your daily token allowance (${limits.dailyTokens.toLocaleString()} tokens). Your quota resets at midnight UTC.`,
      usage,
      limits,
    };
  }

  return { allowed: true, usage, limits };
}
