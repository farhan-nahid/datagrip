import Redis from "ioredis";
import { logger } from "../utils/logger";

export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: "PX", duration: number): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  pttl(key: string): Promise<number>;
  incr(key: string): Promise<number>;
  pexpire(key: string, ms: number): Promise<number>;
  eval?(script: string, numkeys: number, ...args: (string | number)[]): Promise<unknown>;
  publish?(channel: string, message: string): Promise<number>;
  ping(): Promise<string>;
  quit(): Promise<unknown>;
}

const RATE_LIMIT_LUA_SCRIPT = `
local key = KEYS[1]
local window = tonumber(ARGV[1])
local count = redis.call("INCR", key)
local ttl = redis.call("PTTL", key)
if count == 1 or ttl < 0 then
  redis.call("PEXPIRE", key, window)
  ttl = window
end
return { count, ttl }
`;

export async function atomicIncrementRateLimit(
  redis: RedisLike,
  key: string,
  windowMs: number,
): Promise<{ count: number; ttlMs: number }> {
  const safeWindowMs = Math.max(1, Math.floor(windowMs));
  if (typeof redis.eval === "function") {
    const result = await redis.eval(RATE_LIMIT_LUA_SCRIPT, 1, key, safeWindowMs);
    if (Array.isArray(result) && result.length >= 2) {
      const count = Number(result[0]);
      const ttl = Number(result[1]);
      return {
        count: Number.isFinite(count) && count >= 1 ? count : 1,
        ttlMs: Number.isFinite(ttl) && ttl > 0 ? ttl : safeWindowMs,
      };
    }
  }
  // Fallback for minimal test mocks without eval
  const count = await redis.incr(key);
  let ttl = await redis.pttl(key);
  if (count === 1 || ttl < 0) {
    await redis.pexpire(key, safeWindowMs);
    ttl = safeWindowMs;
  }
  return { count, ttlMs: ttl > 0 ? ttl : safeWindowMs };
}

interface GlobalRedisState {
  client: RedisLike | null;
  url: string | null;
}

const globalForRedis = globalThis as unknown as {
  __datagripApiRedisState?: GlobalRedisState;
};

const redisState: GlobalRedisState = globalForRedis.__datagripApiRedisState ?? {
  client: null,
  url: null,
};

if (!globalForRedis.__datagripApiRedisState) {
  globalForRedis.__datagripApiRedisState = redisState;
}

export function createRedisClient(redisUrl: string): Redis {
  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    connectTimeout: 5_000,
    retryStrategy(times) {
      // Keep reconnecting with bounded backoff so API instances recover
      // automatically after a Redis restart or transient network outage.
      return Math.min(times * 250, 5_000);
    },
  });

  client.on("error", (err) => {
    logger.error("Redis client error", {
      error: err instanceof Error ? err.message : "Redis connection error",
    });
  });

  return client;
}

export function getRedisClient(
  redisUrl: string | undefined = process.env.REDIS_URL,
): RedisLike | null {
  const trimmed = redisUrl?.trim();
  if (!trimmed) {
    return redisState.client;
  }
  if (redisState.client && redisState.url === trimmed) {
    return redisState.client;
  }
  const client = createRedisClient(trimmed);
  redisState.client = client;
  redisState.url = trimmed;
  return client;
}

export function setRedisClientForTest(client: RedisLike | null): void {
  redisState.client = client;
  redisState.url = client ? "redis://mock-test" : null;
}

export async function checkRedisHealth(
  redisUrl: string | undefined = process.env.REDIS_URL,
): Promise<{ ok: boolean; configured: boolean; detail: string }> {
  const hasUrl = Boolean(redisUrl?.trim()) || Boolean(redisState.client);
  if (!hasUrl) {
    return {
      ok: true,
      configured: false,
      detail: "in-memory store (non-production)",
    };
  }
  const client = getRedisClient(redisUrl);
  if (!client) {
    return {
      ok: false,
      configured: true,
      detail: "redis client unavailable",
    };
  }
  try {
    const pong = await Promise.race([
      client.ping(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Redis ping timeout")), 2_000),
      ),
    ]);
    return {
      ok: pong === "PONG",
      configured: true,
      detail: pong === "PONG" ? "connected" : `unexpected ping response: ${pong}`,
    };
  } catch (error) {
    return {
      ok: false,
      configured: true,
      detail: error instanceof Error ? error.message : "redis ping failed",
    };
  }
}

export async function closeRedisClient(): Promise<void> {
  if (redisState.client) {
    try {
      await redisState.client.quit();
    } catch {
      // Ignore errors during shutdown
    } finally {
      redisState.client = null;
      redisState.url = null;
    }
  }
}
