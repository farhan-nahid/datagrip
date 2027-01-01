import { afterEach, describe, expect, it } from "bun:test";
import { EventEmitter } from "node:events";
import type Redis from "ioredis";
import type { RedisLike } from "../src/services/redis.service";
import {
  createSessionCleanupCoordinator,
  getSessionCleanupHealth,
  SESSION_REVOKED_CHANNEL,
  setActiveSessionCleanupCoordinator,
} from "../src/services/session-cleanup.service";
import { hashSessionToken } from "../src/services/session.service";

class MockSubscriber extends EventEmitter {
  public subscribeCalls = 0;
  public unsubscribeCalls = 0;
  public quitCalls = 0;
  public disconnectCalls = 0;
  public failNextSubscribe = false;

  async subscribe(_channel: string): Promise<number> {
    this.subscribeCalls += 1;
    if (this.failNextSubscribe) {
      this.failNextSubscribe = false;
      throw new Error("subscribe failed");
    }
    return 1;
  }

  async unsubscribe(_channel: string): Promise<number> {
    this.unsubscribeCalls += 1;
    return 1;
  }

  async quit(): Promise<"OK"> {
    this.quitCalls += 1;
    return "OK";
  }

  disconnect(): void {
    this.disconnectCalls += 1;
  }
}

function makeMockRedis(overrides?: Partial<RedisLike>): RedisLike {
  return {
    async get() {
      return null;
    },
    async set() {
      return "OK";
    },
    async del() {
      return 0;
    },
    async pttl() {
      return -2;
    },
    async incr() {
      return 1;
    },
    async pexpire() {
      return 1;
    },
    async ping() {
      return "PONG";
    },
    async quit() {
      return "OK";
    },
    ...overrides,
  };
}

afterEach(() => {
  setActiveSessionCleanupCoordinator(null);
});

describe("Session Cleanup Observability & Recovery", () => {
  it("preserves local resources during temporary Redis outage and distinguishes Redis check failures from cleanup failures", async () => {
    const sid = hashSessionToken("token-outage-test-1234567890123456");
    const owned = new Set([sid]);
    let redisUp = false;
    let cleanupCalls = 0;

    const sub = new MockSubscriber();
    const coordinator = createSessionCleanupCoordinator({
      redisUrl: "redis://127.0.0.1:6379",
      reconcileIntervalMs: 60_000,
      createSubscriber: () => sub as unknown as Redis,
      getOwnedSessionIds: () => Array.from(owned),
      onCleanupSession: async (id) => {
        cleanupCalls += 1;
        owned.delete(id);
      },
      redisClient: makeMockRedis({
        async get() {
          if (!redisUp) {
            throw new Error("ECONNREFUSED redis");
          }
          return null; // session missing/expired in Redis
        },
      }),
    });

    await coordinator.start();
    try {
      const cleanedDuringOutage = await coordinator.reconcileNow();
      expect(cleanedDuringOutage).toBe(0);
      expect(owned.has(sid)).toBe(true);
      expect(cleanupCalls).toBe(0);

      const healthDuringOutage = coordinator.getHealth();
      expect(healthDuringOutage.totals.redisCheckFailures).toBe(1);
      expect(healthDuringOutage.totals.cleanupFailures).toBe(0);
      expect(healthDuringOutage.lastReconcileResult).toEqual({
        checked: 1,
        cleaned: 0,
        redisCheckFailures: 1,
        cleanupFailures: 0,
      });

      // Redis recovers -> next reconcile cleans up the missing session
      redisUp = true;
      const cleanedAfterRecovery = await coordinator.reconcileNow();
      expect(cleanedAfterRecovery).toBe(1);
      expect(owned.has(sid)).toBe(false);
      expect(cleanupCalls).toBe(1);
    } finally {
      await coordinator.stop();
    }
  });

  it("tracks subscriber disconnection, reconnection, resubscription, and reconciliation", async () => {
    const sid = hashSessionToken("token-reconnect-test-1234567890123");
    const owned = new Set([sid]);
    const sub = new MockSubscriber();

    const coordinator = createSessionCleanupCoordinator({
      redisUrl: "redis://127.0.0.1:6379",
      reconcileIntervalMs: 60_000,
      createSubscriber: () => sub as unknown as Redis,
      getOwnedSessionIds: () => Array.from(owned),
      onCleanupSession: async (id) => {
        owned.delete(id);
      },
      redisClient: makeMockRedis({
        async get(key) {
          return key.includes(":revoked:") ? "1" : null;
        },
      }),
    });

    await coordinator.start();
    try {
      expect(coordinator.isSubscribed()).toBe(true);
      expect(sub.subscribeCalls).toBe(1);

      // Simulate disconnect
      sub.emit("close");
      expect(coordinator.isSubscribed()).toBe(false);
      expect(coordinator.getHealth().totals.subscriberDisconnects).toBe(1);

      // Simulate reconnect -> must resubscribe and reconcile
      sub.emit("ready");
      await new Promise((r) => setTimeout(r, 30));

      expect(coordinator.isSubscribed()).toBe(true);
      expect(sub.subscribeCalls).toBe(2);
      expect(coordinator.getHealth().totals.subscriberReconnects).toBe(1);
      expect(owned.has(sid)).toBe(false);
    } finally {
      await coordinator.stop();
    }
  });

  it("retries failed cleanup operations safely and records recovery metrics", async () => {
    const sid = hashSessionToken("token-retry-test-12345678901234567");
    const owned = new Set([sid]);
    let attempts = 0;
    const sub = new MockSubscriber();

    const coordinator = createSessionCleanupCoordinator({
      redisUrl: "redis://127.0.0.1:6379",
      reconcileIntervalMs: 60_000,
      retryDelayMs: 20,
      maxCleanupRetries: 2,
      createSubscriber: () => sub as unknown as Redis,
      getOwnedSessionIds: () => Array.from(owned),
      onCleanupSession: async (id) => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error("temporary pool shutdown failure");
        }
        owned.delete(id);
      },
      redisClient: makeMockRedis(),
    });

    await coordinator.start();
    try {
      sub.emit(
        "message",
        SESSION_REVOKED_CHANNEL,
        JSON.stringify({ sessionId: sid, reason: "revoked", timestamp: Date.now() }),
      );

      await new Promise((r) => setTimeout(r, 80));

      expect(attempts).toBe(2);
      expect(owned.has(sid)).toBe(false);

      const health = coordinator.getHealth();
      expect(health.totals.cleanupFailures).toBe(1);
      expect(health.totals.cleanupRetries).toBe(1);
      expect(health.totals.cleanupRetriesSucceeded).toBe(1);
      expect(health.totals.sessionsCleaned).toBe(1);
    } finally {
      await coordinator.stop();
    }
  });

  it("deduplicates concurrent and back-to-back invalidation events and isolates unrelated sessions", async () => {
    const sidA = hashSessionToken("token-dedupe-a-123456789012345678");
    const sidB = hashSessionToken("token-dedupe-b-123456789012345678");
    const owned = new Set([sidA, sidB]);
    let cleanupCountA = 0;
    let cleanupCountB = 0;
    const sub = new MockSubscriber();

    const coordinator = createSessionCleanupCoordinator({
      redisUrl: "redis://127.0.0.1:6379",
      reconcileIntervalMs: 60_000,
      recentCleanupTtlMs: 5_000,
      createSubscriber: () => sub as unknown as Redis,
      getOwnedSessionIds: () => Array.from(owned),
      onCleanupSession: async (id) => {
        await new Promise((r) => setTimeout(r, 20));
        if (id === sidA) cleanupCountA += 1;
        if (id === sidB) cleanupCountB += 1;
        owned.delete(id);
      },
      redisClient: makeMockRedis(),
    });

    setActiveSessionCleanupCoordinator(coordinator);
    await coordinator.start();
    try {
      const payload = JSON.stringify({
        sessionId: sidA,
        reason: "revoked",
        timestamp: Date.now(),
      });
      // Fire two concurrent duplicate events and one follow-up duplicate
      sub.emit("message", SESSION_REVOKED_CHANNEL, payload);
      sub.emit("message", SESSION_REVOKED_CHANNEL, payload);
      await new Promise((r) => setTimeout(r, 50));
      sub.emit("message", SESSION_REVOKED_CHANNEL, payload);
      await new Promise((r) => setTimeout(r, 20));

      expect(cleanupCountA).toBe(1);
      expect(cleanupCountB).toBe(0);
      expect(owned.has(sidA)).toBe(false);
      expect(owned.has(sidB)).toBe(true);

      const health = getSessionCleanupHealth();
      expect(health).not.toBeNull();
      expect(health?.totals.pubsubEventsReceived).toBe(3);
      expect(health?.totals.duplicateEventsSkipped).toBe(2);
      expect(health?.totals.sessionsCleaned).toBe(1);

      // Health payload must never expose session identifiers or tokens
      const serialized = JSON.stringify(health);
      expect(serialized).not.toContain(sidA);
      expect(serialized).not.toContain(sidA.slice(0, 8));
      expect(serialized).not.toContain(sidB);
    } finally {
      await coordinator.stop();
    }
  });
});
