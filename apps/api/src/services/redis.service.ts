import Redis from "ioredis";
import { logger } from "../utils/logger";

export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: "PX", duration: number): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  pttl(key: string): Promise<number>;
  incr(key: string): Promise<number>;
  pexpire(key: string, ms: number): Promise<number>;
  ping(): Promise<string>;
  quit(): Promise<unknown>;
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
      if (times > 5) return null;
      return Math.min(times * 200, 2_000);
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
