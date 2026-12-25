import type Redis from "ioredis";
import {
  listActiveSessionIdsInConnectionManager,
  listActiveSessionIdsInExecutionManager,
  removeExpiredConnectionsInternal,
} from "../database";
import { logger } from "../utils/logger";
import { createRedisClient, getRedisClient, type RedisLike } from "./redis.service";
import {
  cleanupSessionResources,
  DEFAULT_SESSION_TTL_MS,
  resolveSessionTtlMs,
} from "./session.service";

export const SESSION_REVOKED_CHANNEL = "datagrip:events:session-revoked";
const SESSION_ID_HASH_PATTERN = /^[0-9a-f]{64}$/;
const DEFAULT_RECONCILE_INTERVAL_MS = 30_000;

export interface SessionInvalidationEvent {
  sessionId: string;
  reason: "revoked" | "expired";
  timestamp: number;
}

export async function publishSessionInvalidation(
  redis: RedisLike,
  sessionId: string,
  reason: "revoked" | "expired",
): Promise<void> {
  if (!SESSION_ID_HASH_PATTERN.test(sessionId) || typeof redis.publish !== "function") {
    return;
  }
  const payload: SessionInvalidationEvent = {
    sessionId,
    reason,
    timestamp: Date.now(),
  };
  try {
    await redis.publish(SESSION_REVOKED_CHANNEL, JSON.stringify(payload));
  } catch (error) {
    logger.warn("Failed to publish session invalidation event", {
      sessionIdPrefix: sessionId.slice(0, 8),
      reason,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

function getProcessOwnedSessionIds(): string[] {
  const ids = new Set<string>([
    ...listActiveSessionIdsInConnectionManager(),
    ...listActiveSessionIdsInExecutionManager(),
  ]);
  return Array.from(ids);
}

export interface SessionCleanupCoordinatorOptions {
  redisUrl: string;
  reconcileIntervalMs?: number;
  maxResourceIdleMs?: number;
  getOwnedSessionIds?: () => string[];
  onCleanupSession?: (sessionId: string) => Promise<void>;
  onExpireIdleResources?: (maxIdleMs: number) => Promise<void>;
  redisClient?: RedisLike;
}

export interface SessionCleanupCoordinator {
  start(): Promise<void>;
  stop(): Promise<void>;
  reconcileNow(): Promise<number>;
  isSubscribed(): boolean;
  getSubscriberForTest(): Redis | null;
}

export function createSessionCleanupCoordinator(
  options: SessionCleanupCoordinatorOptions,
): SessionCleanupCoordinator {
  const reconcileIntervalMs = Math.max(
    50,
    options.reconcileIntervalMs ?? DEFAULT_RECONCILE_INTERVAL_MS,
  );
  const maxResourceIdleMs =
    options.maxResourceIdleMs ?? resolveSessionTtlMs() ?? DEFAULT_SESSION_TTL_MS;
  const getOwnedSessionIds = options.getOwnedSessionIds ?? getProcessOwnedSessionIds;
  const onCleanupSession = options.onCleanupSession ?? cleanupSessionResources;
  const onExpireIdleResources =
    options.onExpireIdleResources ??
    (async (idleMs: number) => {
      await removeExpiredConnectionsInternal(idleMs);
    });

  let subscriber: Redis | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let subscribed = false;
  let stopped = false;
  let reconciling = false;

  async function reconcileNow(): Promise<number> {
    if (stopped || reconciling) return 0;
    reconciling = true;
    let cleaned = 0;
    try {
      await onExpireIdleResources(maxResourceIdleMs).catch(() => {});
      const ownedSessionIds = getOwnedSessionIds();
      if (ownedSessionIds.length === 0) return 0;

      const redis = options.redisClient ?? getRedisClient(options.redisUrl);
      if (!redis) return 0;

      for (const sessionId of ownedSessionIds) {
        if (!SESSION_ID_HASH_PATTERN.test(sessionId)) continue;
        try {
          const [activeRecord, revokedFlag] = await Promise.all([
            redis.get(`datagrip:sess:${sessionId}`),
            redis.get(`datagrip:sess:revoked:${sessionId}`),
          ]);
          if (revokedFlag || !activeRecord) {
            await onCleanupSession(sessionId);
            cleaned += 1;
          }
        } catch {
          // Do not evict active local resources on transient Redis outages;
          // bounded resource lifetimes handle prolonged unavailability.
        }
      }
      return cleaned;
    } finally {
      reconciling = false;
    }
  }

  async function handleMessage(channel: string, rawMessage: string): Promise<void> {
    if (channel !== SESSION_REVOKED_CHANNEL || stopped) return;
    let parsed: Partial<SessionInvalidationEvent>;
    try {
      parsed = JSON.parse(rawMessage) as Partial<SessionInvalidationEvent>;
    } catch {
      return;
    }
    if (
      typeof parsed.sessionId !== "string" ||
      !SESSION_ID_HASH_PATTERN.test(parsed.sessionId)
    ) {
      return;
    }
    try {
      await onCleanupSession(parsed.sessionId);
    } catch (error) {
      logger.warn("Session cleanup handler failed", {
        sessionIdPrefix: parsed.sessionId.slice(0, 8),
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function start(): Promise<void> {
    if (stopped || subscriber) return;

    subscriber = createRedisClient(options.redisUrl);
    subscriber.on("message", (channel, message) => {
      void handleMessage(channel, message);
    });
    subscriber.on("ready", () => {
      if (stopped) return;
      subscribed = true;
      void reconcileNow();
    });
    subscriber.on("close", () => {
      subscribed = false;
    });
    subscriber.on("end", () => {
      subscribed = false;
    });

    try {
      await subscriber.subscribe(SESSION_REVOKED_CHANNEL);
      subscribed = true;
    } catch (error) {
      subscribed = false;
      logger.warn("Initial Redis session-cleanup subscription failed; will retry", {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    timer = setInterval(() => {
      void reconcileNow();
    }, reconcileIntervalMs);
    if (typeof timer.unref === "function") {
      timer.unref();
    }
  }

  async function stop(): Promise<void> {
    stopped = true;
    subscribed = false;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (subscriber) {
      try {
        await subscriber.unsubscribe(SESSION_REVOKED_CHANNEL).catch(() => {});
        await subscriber.quit();
      } catch {
        subscriber.disconnect();
      } finally {
        subscriber = null;
      }
    }
  }

  return {
    start,
    stop,
    reconcileNow,
    isSubscribed: () => subscribed,
    getSubscriberForTest: () => subscriber,
  };
}
