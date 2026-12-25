import type { MiddlewareHandler } from "hono";
import { isDistributedMode } from "../config/deployment";
import { getRedisClient } from "../services/redis.service";
import type { AppEnv } from "../types";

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

function getClientIp(headers: Headers): string {
  if (process.env.DATAGRIP_TRUST_PROXY?.trim().toLowerCase() === "true") {
    const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
    const realIp = headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
  }
  return "127.0.0.1";
}

export function rateLimitMiddleware(
  options: RateLimitOptions,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const now = Date.now();
    const sessionId = c.get("sessionId");
    const ip = getClientIp(c.req.raw.headers);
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
        count = await redis.incr(key);
        if (count === 1) {
          await redis.pexpire(key, options.windowMs);
        }
        const ttl = await redis.pttl(key);
        resetAt = now + (ttl > 0 ? ttl : options.windowMs);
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
