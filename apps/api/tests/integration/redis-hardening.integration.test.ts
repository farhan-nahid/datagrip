import { afterAll, afterEach, describe, expect, it } from "bun:test";
import type { ServerConnectionConfig } from "@datagrip/contracts";
import { createApp } from "../../src/app";
import {
  cleanupAllManagedState,
  closeAllPools,
  getConnectionConfig,
  registerConnectionConfig,
} from "../../src/database";
import { rateLimitMiddleware } from "../../src/middleware/rate-limit.middleware";
import {
  atomicIncrementRateLimit,
  closeRedisClient,
  createRedisClient,
  getRedisClient,
} from "../../src/services/redis.service";
import { hashSessionToken } from "../../src/services/session.service";
import { createSessionCleanupCoordinator } from "../../src/services/session-cleanup.service";
import { Hono } from "hono";
import type { AppEnv } from "../../src/types";

const REDIS_URL = process.env.REDIS_URL?.trim();
const ORIGIN = "http://localhost:3000";
const HOST = "localhost:4000";

function extractCookie(res: Response): string {
  const header = res.headers.get("set-cookie") ?? "";
  const match = header.match(/datagrip_session=([^;]+)/);
  if (!match) throw new Error("Missing datagrip_session cookie");
  return match[1];
}

afterEach(async () => {
  await cleanupAllManagedState();
  await closeAllPools();
});

afterAll(async () => {
  await closeRedisClient();
});

describe("Redis Hardening Integration (Rate Limit, Cross-Replica Cleanup, Recovery)", () => {
  it("enforces atomic Redis rate limiting under concurrency, expiration, missing TTL, and multiple instances", async () => {
    if (!REDIS_URL) return;

    const redis = getRedisClient(REDIS_URL);
    expect(redis).not.toBeNull();
    if (!redis) return;

    const bucket = `rl-int-${Date.now()}`;
    const app1 = new Hono<AppEnv>();
    const app2 = new Hono<AppEnv>();
    const mw = rateLimitMiddleware({ bucket, maxRequests: 5, windowMs: 400 });
    app1.use("/ping", mw);
    app2.use("/ping", mw);
    app1.get("/ping", (c) => c.json({ ok: true }));
    app2.get("/ping", (c) => c.json({ ok: true }));

    try {
      // 1. Concurrent requests across two independent instances
      const requests = Array.from({ length: 12 }, (_, idx) => {
        const target = idx % 2 === 0 ? app1 : app2;
        return target.request("/ping");
      });
      const responses = await Promise.all(requests);
      const okCount = responses.filter((r) => r.status === 200).length;
      const limitedCount = responses.filter((r) => r.status === 429).length;
      expect(okCount).toBe(5);
      expect(limitedCount).toBe(7);

      const limitedRes = responses.find((r) => r.status === 429);
      expect(limitedRes?.headers.get("Retry-After")).toBeTruthy();
      expect(limitedRes?.headers.get("X-RateLimit-Limit")).toBe("5");
      expect(limitedRes?.headers.get("X-RateLimit-Remaining")).toBe("0");

      // 2. Expiration resets the counter
      await new Promise((r) => setTimeout(r, 500));
      const afterExpiry = await app1.request("/ping");
      expect(afterExpiry.status).toBe(200);

      // 3. Existing key without TTL (PTTL == -1) is healed atomically with bounded TTL
      const rawClient = createRedisClient(REDIS_URL);
      try {
        const orphanKey = `datagrip:rl:orphan-${Date.now()}`;
        await rawClient.set(orphanKey, "4");
        expect(await rawClient.pttl(orphanKey)).toBe(-1);

        const res = await atomicIncrementRateLimit(redis, orphanKey, 1500);
        expect(res.count).toBe(5);
        expect(res.ttlMs).toBeGreaterThan(0);
        expect(res.ttlMs).toBeLessThanOrEqual(1500);

        const actualTtl = await rawClient.pttl(orphanKey);
        expect(actualTtl).toBeGreaterThan(0);
        expect(actualTtl).toBeLessThanOrEqual(1500);
        await rawClient.del(orphanKey);
      } finally {
        await rawClient.quit();
      }
    } finally {
      await redis.del(`datagrip:rl:${bucket}:127.0.0.1`).catch(() => {});
    }
  });

  it("cleans up process-local resources on Replica A when revoked on Replica B and recovers from missed Pub/Sub", async () => {
    if (!REDIS_URL) return;

    const replicaA = createApp();
    const replicaB = createApp();

    // Separate resource registries simulating two independent processes
    const replicaAResources = new Map<string, Set<string>>();
    const coordinatorA = createSessionCleanupCoordinator({
      redisUrl: REDIS_URL,
      reconcileIntervalMs: 60_000,
      getOwnedSessionIds: () => Array.from(replicaAResources.keys()),
      onCleanupSession: async (sessionId) => {
        replicaAResources.delete(sessionId);
      },
    });
    await coordinatorA.start();

    let sessionId1: string | null = null;
    let sessionId2: string | null = null;

    try {
      // 1. Create two sessions on Replica A
      const res1 = await replicaA.request("/api/auth/session", {
        method: "POST",
        headers: { Origin: ORIGIN, Host: HOST },
      });
      const res2 = await replicaA.request("/api/auth/session", {
        method: "POST",
        headers: { Origin: ORIGIN, Host: HOST },
      });
      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);

      const token1 = extractCookie(res1);
      const token2 = extractCookie(res2);
      sessionId1 = hashSessionToken(token1);
      sessionId2 = hashSessionToken(token2);

      // Register DB resources on Replica A for both sessions
      replicaAResources.set(sessionId1, new Set(["conn-1"]));
      replicaAResources.set(sessionId2, new Set(["conn-2"]));
      const conn1: ServerConnectionConfig = {
        id: `cross-rep-conn-${Date.now()}`,
        name: "Replica A DB",
        engine: "postgresql",
        host: "127.0.0.1",
        port: 5432,
        database: "dg_main",
        username: "dg_test",
        password: "secret",
        sslMode: "disable",
      };
      registerConnectionConfig(conn1, sessionId1);

      // 2. Revoke session 1 on Replica B -> Replica A receives Pub/Sub & cleans up session 1 only
      const revokeRes = await replicaB.request("/api/auth/session", {
        method: "DELETE",
        headers: {
          Origin: ORIGIN,
          Host: HOST,
          Cookie: `datagrip_session=${token1}`,
        },
      });
      expect(revokeRes.status).toBe(200);

      // Wait briefly for Pub/Sub delivery
      for (let i = 0; i < 20 && replicaAResources.has(sessionId1); i += 1) {
        await new Promise((r) => setTimeout(r, 25));
      }
      expect(replicaAResources.has(sessionId1)).toBe(false);
      // Session 2's resources must remain untouched
      expect(replicaAResources.has(sessionId2)).toBe(true);
      expect(getConnectionConfig(conn1.id, sessionId1)).toBeUndefined();

      // 3. Simulate disconnected subscriber on Replica A, revoke session 2 on Replica B,
      // then verify reconciliation recovers and cleans up session 2.
      const sub = coordinatorA.getSubscriberForTest();
      expect(sub).not.toBeNull();
      sub?.disconnect(false);
      await new Promise((r) => setTimeout(r, 50));

      const revoke2Res = await replicaB.request("/api/auth/session", {
        method: "DELETE",
        headers: {
          Origin: ORIGIN,
          Host: HOST,
          Cookie: `datagrip_session=${token2}`,
        },
      });
      expect(revoke2Res.status).toBe(200);

      const cleaned = await coordinatorA.reconcileNow();
      expect(cleaned).toBeGreaterThanOrEqual(1);
      expect(replicaAResources.has(sessionId2)).toBe(false);
    } finally {
      await coordinatorA.stop();
      const redis = getRedisClient(REDIS_URL);
      const keysToDelete = [sessionId1, sessionId2]
        .filter((id): id is string => Boolean(id))
        .flatMap((id) => [`datagrip:sess:${id}`, `datagrip:sess:revoked:${id}`]);
      if (redis && keysToDelete.length > 0) {
        await redis.del(...keysToDelete).catch(() => {});
      }
    }
  });

  it("handles Redis client recovery and fails closed without falling back to in-memory state", async () => {
    if (!REDIS_URL) return;

    const app = createApp();
    const created = await app.request("/api/auth/session", {
      method: "POST",
      headers: { Origin: ORIGIN, Host: HOST },
    });
    expect(created.status).toBe(200);
    const token = extractCookie(created);

    // Close and re-establish Redis client (simulating reconnect after restart)
    await closeRedisClient();
    const checkAfterReconnect = await app.request("/api/auth/session", {
      headers: { Cookie: `datagrip_session=${token}` },
    });
    expect(checkAfterReconnect.status).toBe(200);

    // Fail-closed check: invalid/unreachable Redis URL in production must return 503
    const prevNodeEnv = process.env.NODE_ENV;
    const prevRedisUrl = process.env.REDIS_URL;
    try {
      await closeRedisClient();
      process.env.NODE_ENV = "production";
      delete process.env.REDIS_URL;
      const failClosedRes = await app.request("/api/auth/session", {
        method: "POST",
        headers: { Origin: ORIGIN, Host: HOST },
      });
      expect(failClosedRes.status).toBe(503);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevRedisUrl !== undefined) {
        process.env.REDIS_URL = prevRedisUrl;
      }
      const cleanupClient = getRedisClient(REDIS_URL);
      if (cleanupClient) {
        await cleanupClient
          .del(`datagrip:sess:${hashSessionToken(token)}`)
          .catch(() => {});
      }
      await closeRedisClient();
    }
  });
});
