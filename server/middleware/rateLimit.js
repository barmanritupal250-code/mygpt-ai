import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

export const apiLimiter = rateLimit({
  windowMs: env.limits.rateLimitWindowMs,
  max: env.limits.rateLimitMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.uid || req.ip || 'anonymous',
  message: {
    error: 'Too many requests. Please slow down and try again in a moment.',
    code: 'RATE_LIMITED',
  },
});

export const aiLimiter = rateLimit({
  windowMs: env.limits.rateLimitWindowMs,
  max: env.limits.aiRateLimitMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.uid || req.ip || 'anonymous',
  message: {
    error: 'AI request rate limit reached. Please wait a minute before sending another request.',
    code: 'AI_RATE_LIMITED',
  },
});
