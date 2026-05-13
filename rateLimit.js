/**
 * SBAcommand Rate Limiter
 *
 * In-memory rate limiting for Vercel serverless functions.
 * Limits: 20 requests/hour and 50 requests/day per IP.
 *
 * PRODUCTION UPGRADE: swap for Upstash Redis when scaling.
 * See bottom of file for drop-in replacement code.
 */

const store = new Map();

const LIMITS = {
  hour: { max: 20, windowMs: 60 * 60 * 1000 },
  day:  { max: 50, windowMs: 24 * 60 * 60 * 1000 },
};

function getKey(ip, window) {
  const slot = Math.floor(Date.now() / LIMITS[window].windowMs);
  return `${ip}:${window}:${slot}`;
}

function increment(key, windowMs) {
  const now = Date.now();
  const entry = store.get(key);
  if (!entry || now > entry.expiresAt) {
    store.set(key, { count: 1, expiresAt: now + windowMs });
    return 1;
  }
  entry.count += 1;
  return entry.count;
}

let callCount = 0;
function maybePrune() {
  if (++callCount % 100 !== 0) return;
  const now = Date.now();
  for (const [key, val] of store.entries()) {
    if (now > val.expiresAt) store.delete(key);
  }
}

export function checkRateLimit(ip) {
  maybePrune();
  for (const [window, cfg] of Object.entries(LIMITS)) {
    const key = getKey(ip, window);
    const count = increment(key, cfg.windowMs);
    if (count > cfg.max) {
      const entry = store.get(key);
      const retryAfter = Math.ceil((entry.expiresAt - Date.now()) / 1000);
      return {
        allowed: false,
        reason: `Rate limit exceeded: ${cfg.max} requests per ${window}. Try again in ${Math.ceil(retryAfter / 60)} minute(s).`,
        retryAfter,
      };
    }
  }
  return { allowed: true };
}

/*
 * ── PRODUCTION UPGRADE: Upstash Redis ──────────────────────────────────────
 * npm install @upstash/ratelimit @upstash/redis
 * Add to Vercel env vars: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN
 *
 * import { Ratelimit } from "@upstash/ratelimit";
 * import { Redis } from "@upstash/redis";
 * const ratelimit = new Ratelimit({
 *   redis: Redis.fromEnv(),
 *   limiter: Ratelimit.slidingWindow(20, "1 h"),
 * });
 * export async function checkRateLimit(ip) {
 *   const { success, reset } = await ratelimit.limit(ip);
 *   return { allowed: success, retryAfter: Math.ceil((reset - Date.now()) / 1000) };
 * }
 * ────────────────────────────────────────────────────────────────────────────
 */
