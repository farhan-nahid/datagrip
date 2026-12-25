import type { MiddlewareHandler } from "hono";
import { isDistributedMode } from "../config/deployment";
import { atomicIncrementRateLimit, getRedisClient } from "../services/redis.service";
import type { AppEnv } from "../types";
import { resolveClientIp } from "../utils/proxy-trust";

export interface RateLimitOptions {
  bucket: string;
  maxRequests: number;
  windowMs: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

interface GlobalRateLimitStore {
  entries: Map<string, RateLimitEntry>;
}

const globalForRateLimit = globalThis as unknown as {
  __datagripApiRateLimitStore?: GlobalRateLimitStore;
};

const rateLimitStore: GlobalRateLimitStore =
  globalForRateLimit.__datagripApiRateLimitStore ?? {
    entries: new Map<string, RateLimitEntry>(),
  };

if (!globalForRateLimit.__datagripApiRateLimitStore) {
  globalForRateLimit.__datagripApiRateLimitStore = rateLimitStore;
}

function pruneExpiredInMemoryEntries(now: number): void {
  if (rateLimitStore.entries.size < 1000) return;
  for (const [k, v] of rateLimitStore.entries.entries()) {
    if (now >= v.resetAt) {
      rateLimitStore.entries.delete(k);
    }
  }
}

export function rateLimitMiddleware(
  options: RateLimitOptions,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const now = Date.now();
    const sessionId = c.get("sessionId");
    const ip = resolveClientIp(c.req.raw.headers, c.env?.remoteAddress);
    const identity = sessionId ? `sess:${sessionId}` : `ip:${ip}`;
    const key = `datagrip:rl:${options.bucket}:${identity}`;

    const redisUrl = process.env.REDIS_URL?.trim();
    const mustUseRedis =
      process.env.NODE_ENV === "production" ||
      isDistributedMode(process.env.DATAGRIP_DEPLOYMENT_MODE) ||
      Boolean(redisUrl);

    let count: number;
    let resetAt: number;

    if (mustUseRedis) {
      const redis = getRedisClient(redisUrl);
      if (!redis) {
        return c.json(
          {
            ok: false,
            error: "Rate limiter unavailable (Redis connection missing).",
            requestId: c.get("requestId"),
          },
          503,
        );
      }
      try {
        const res = await atomicIncrementRateLimit(redis, key, options.windowMs);
        count = res.count;
        resetAt = now + res.ttlMs;
      } catch {
        return c.json(
          {
            ok: false,
            error: "Rate limiter unavailable (Redis error).",
            requestId: c.get("requestId"),
          },
          503,
        );
      }
    } else {
      pruneExpiredInMemoryEntries(now);
      let entry = rateLimitStore.entries.get(key);
      if (!entry || now >= entry.resetAt) {
        entry = { count: 0, resetAt: now + options.windowMs };
        rateLimitStore.entries.set(key, entry);
      }
      entry.count += 1;
      count = entry.count;
      resetAt = entry.resetAt;
    }

    const remaining = Math.max(0, options.maxRequests - count);
    c.header("X-RateLimit-Limit", String(options.maxRequests));
    c.header("X-RateLimit-Remaining", String(remaining));
    c.header("X-RateLimit-Reset", String(Math.ceil(resetAt / 1000)));

    if (count > options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((resetAt - now) / 1000));
      c.header("Retry-After", String(retryAfterSec));
      return c.json(
        {
          ok: false,
          error: "Rate limit exceeded. Please try again later.",
          requestId: c.get("requestId"),
        },
        429,
      );
    }

    await next();
  };
}

export function clearRateLimitsForTest(): void {
  rateLimitStore.entries.clear();
}
