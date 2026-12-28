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
const DEFAULT_RETRY_DELAY_MS = 1_000;
const DEFAULT_MAX_CLEANUP_RETRIES = 3;
const DEFAULT_RECENT_CLEANUP_TTL_MS = 5_000;

export interface SessionCleanupHealth {
  subscribed: boolean;
  reconciling: boolean;
  inFlightCleanups: number;
  pendingRetries: number;
  lastReconcileAt: string | null;
  lastReconcileDurationMs: number | null;
  lastReconcileResult: {
    checked: number;
    cleaned: number;
    redisCheckFailures: number;
    cleanupFailures: number;
  } | null;
  totals: {
    reconcileRuns: number;
    pubsubEventsReceived: number;
    duplicateEventsSkipped: number;
    sessionsCleaned: number;
    redisCheckFailures: number;
    cleanupFailures: number;
    cleanupRetries: number;
    cleanupRetriesSucceeded: number;
    subscriberDisconnects: number;
    subscriberReconnects: number;
  };
}

let activeCoordinator: SessionCleanupCoordinator | null = null;

export function setActiveSessionCleanupCoordinator(
  coordinator: SessionCleanupCoordinator | null,
): void {
  activeCoordinator = coordinator;
}

export function getSessionCleanupHealth(): SessionCleanupHealth | null {
  return activeCoordinator ? activeCoordinator.getHealth() : null;
}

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
  retryDelayMs?: number;
  maxCleanupRetries?: number;
  recentCleanupTtlMs?: number;
  getOwnedSessionIds?: () => string[];
  onCleanupSession?: (sessionId: string) => Promise<void>;
  onExpireIdleResources?: (maxIdleMs: number) => Promise<void>;
  redisClient?: RedisLike;
  createSubscriber?: (redisUrl: string) => Redis;
}

export interface SessionCleanupCoordinator {
  start(): Promise<void>;
  stop(): Promise<void>;
  reconcileNow(): Promise<number>;
  isSubscribed(): boolean;
  getHealth(): SessionCleanupHealth;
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
  const retryDelayMs = Math.max(10, options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);
  const maxCleanupRetries = Math.max(
    0,
    options.maxCleanupRetries ?? DEFAULT_MAX_CLEANUP_RETRIES,
  );
  const recentCleanupTtlMs = Math.max(
    0,
    options.recentCleanupTtlMs ?? DEFAULT_RECENT_CLEANUP_TTL_MS,
  );
  const getOwnedSessionIds = options.getOwnedSessionIds ?? getProcessOwnedSessionIds;
  const onCleanupSession = options.onCleanupSession ?? cleanupSessionResources;
  const onExpireIdleResources =
    options.onExpireIdleResources ??
    (async (idleMs: number) => {
      await removeExpiredConnectionsInternal(idleMs);
    });
  const subscriberFactory = options.createSubscriber ?? createRedisClient;

  let subscriber: Redis | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let subscribed = false;
  let hasConnectedOnce = false;
  let stopped = false;
  let reconciling = false;

  const inFlightCleanups = new Map<string, Promise<boolean>>();
  const retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const recentlyCleanedAt = new Map<string, number>();

  let lastReconcileAt: string | null = null;
  let lastReconcileDurationMs: number | null = null;
  let lastReconcileResult: SessionCleanupHealth["lastReconcileResult"] = null;
  const totals: SessionCleanupHealth["totals"] = {
    reconcileRuns: 0,
    pubsubEventsReceived: 0,
    duplicateEventsSkipped: 0,
    sessionsCleaned: 0,
    redisCheckFailures: 0,
    cleanupFailures: 0,
    cleanupRetries: 0,
    cleanupRetriesSucceeded: 0,
    subscriberDisconnects: 0,
    subscriberReconnects: 0,
  };

  function pruneRecentlyCleaned(now: number): void {
    if (recentlyCleanedAt.size <= 1000) return;
    for (const [id, ts] of recentlyCleanedAt.entries()) {
      if (now - ts >= recentCleanupTtlMs) {
        recentlyCleanedAt.delete(id);
      }
    }
  }

  function clearRetryTimer(sessionId: string): void {
    const existing = retryTimers.get(sessionId);
    if (existing) {
      clearTimeout(existing);
      retryTimers.delete(sessionId);
    }
  }

  function scheduleCleanupRetry(sessionId: string, nextAttempt: number): void {
    if (stopped || nextAttempt > maxCleanupRetries || retryTimers.has(sessionId)) {
      return;
    }
    const delay = retryDelayMs * 2 ** (nextAttempt - 1);
    const retryTimer = setTimeout(() => {
      retryTimers.delete(sessionId);
      if (stopped) return;
      totals.cleanupRetries += 1;
      void runCleanupWithDedupe(sessionId, "retry", nextAttempt);
    }, delay);
    if (typeof retryTimer.unref === "function") {
      retryTimer.unref();
    }
    retryTimers.set(sessionId, retryTimer);
  }

  async function runCleanupWithDedupe(
    sessionId: string,
    source: "pubsub" | "reconcile" | "retry",
    retryAttempt = 0,
  ): Promise<boolean> {
    if (stopped || !SESSION_ID_HASH_PATTERN.test(sessionId)) return false;

    const existing = inFlightCleanups.get(sessionId);
    if (existing) {
      totals.duplicateEventsSkipped += 1;
      await existing;
      return false;
    }

    if (source === "pubsub" && recentCleanupTtlMs > 0) {
      const cleanedAt = recentlyCleanedAt.get(sessionId);
      if (cleanedAt !== undefined && Date.now() - cleanedAt < recentCleanupTtlMs) {
        totals.duplicateEventsSkipped += 1;
        return false;
      }
    }

    const promise = (async () => {
      const startedAt = performance.now();
      try {
        await onCleanupSession(sessionId);
        const now = Date.now();
        clearRetryTimer(sessionId);
        if (recentCleanupTtlMs > 0) {
          recentlyCleanedAt.set(sessionId, now);
          pruneRecentlyCleaned(now);
        }
        totals.sessionsCleaned += 1;
        if (retryAttempt > 0) {
          totals.cleanupRetriesSucceeded += 1;
        }
        logger.info("Session resources cleaned", {
          sessionIdPrefix: sessionId.slice(0, 8),
          source,
          attempt: retryAttempt + 1,
          durationMs: Math.round(performance.now() - startedAt),
        });
        return true;
      } catch (error) {
        totals.cleanupFailures += 1;
        logger.warn("Session resource cleanup failed", {
          sessionIdPrefix: sessionId.slice(0, 8),
          source,
          attempt: retryAttempt + 1,
          error: error instanceof Error ? error.message : String(error),
        });
        scheduleCleanupRetry(sessionId, retryAttempt + 1);
        return false;
      } finally {
        inFlightCleanups.delete(sessionId);
      }
    })();

    inFlightCleanups.set(sessionId, promise);
    return promise;
  }

  async function reconcileNow(): Promise<number> {
    if (stopped || reconciling) return 0;
    reconciling = true;
    const startedAt = performance.now();
    let checked = 0;
    let cleaned = 0;
    let redisCheckFailures = 0;
    let cleanupFailures = 0;

    try {
      await onExpireIdleResources(maxResourceIdleMs).catch((error) => {
        logger.warn("Idle connection expiration check failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      });

      const ownedSessionIds = getOwnedSessionIds();
      if (ownedSessionIds.length === 0) {
        return 0;
      }

      const redis = options.redisClient ?? getRedisClient(options.redisUrl);
      if (!redis) {
        redisCheckFailures = ownedSessionIds.length;
        totals.redisCheckFailures += redisCheckFailures;
        logger.warn("Redis client unavailable during session reconciliation", {
          ownedSessionCount: ownedSessionIds.length,
        });
        return 0;
      }

      for (const sessionId of ownedSessionIds) {
        if (!SESSION_ID_HASH_PATTERN.test(sessionId)) continue;
        checked += 1;

        let shouldCleanup = false;
        try {
          const [activeRecord, revokedFlag] = await Promise.all([
            redis.get(`datagrip:sess:${sessionId}`),
            redis.get(`datagrip:sess:revoked:${sessionId}`),
          ]);
          shouldCleanup = Boolean(revokedFlag || !activeRecord);
        } catch (error) {
          redisCheckFailures += 1;
          totals.redisCheckFailures += 1;
          logger.warn(
            "Redis check failed during session reconciliation; preserving local resources",
            {
              sessionIdPrefix: sessionId.slice(0, 8),
              error: error instanceof Error ? error.message : String(error),
            },
          );
          // Do not evict active local resources on transient Redis outages;
          // bounded resource lifetimes handle prolonged unavailability.
          continue;
        }

        if (shouldCleanup) {
          const hadInFlight = inFlightCleanups.has(sessionId);
          const didClean = await runCleanupWithDedupe(sessionId, "reconcile", 0);
          if (didClean) {
            cleaned += 1;
          } else if (!hadInFlight) {
            cleanupFailures += 1;
          }
        }
      }
      return cleaned;
    } finally {
      reconciling = false;
      const durationMs = Math.round(performance.now() - startedAt);
      lastReconcileAt = new Date().toISOString();
      lastReconcileDurationMs = durationMs;
      lastReconcileResult = {
        checked,
        cleaned,
        redisCheckFailures,
        cleanupFailures,
      };
      totals.reconcileRuns += 1;

      if (cleaned > 0 || redisCheckFailures > 0 || cleanupFailures > 0) {
        logger.info("Session reconciliation completed", {
          durationMs,
          checked,
          cleaned,
          redisCheckFailures,
          cleanupFailures,
        });
      }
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
    totals.pubsubEventsReceived += 1;
    await runCleanupWithDedupe(parsed.sessionId, "pubsub", 0);
  }

  async function start(): Promise<void> {
    if (stopped || subscriber) return;

    subscriber = subscriberFactory(options.redisUrl);
    subscriber.on("message", (channel, message) => {
      void handleMessage(channel, message);
    });
    subscriber.on("ready", () => {
      if (stopped) return;
      const isReconnect = hasConnectedOnce;
      hasConnectedOnce = true;

      if (isReconnect) {
        totals.subscriberReconnects += 1;
        logger.info("Redis session-cleanup subscriber reconnected; resubscribing");
        void Promise.resolve(subscriber?.subscribe(SESSION_REVOKED_CHANNEL))
          .then(() => {
            if (stopped) return;
            subscribed = true;
            void reconcileNow();
          })
          .catch((error) => {
            subscribed = false;
            logger.warn("Redis session-cleanup resubscription failed after reconnect", {
              error: error instanceof Error ? error.message : String(error),
            });
          });
        return;
      }

      subscribed = true;
      void reconcileNow();
    });
    subscriber.on("close", () => {
      if (subscribed) {
        totals.subscriberDisconnects += 1;
        logger.warn("Redis session-cleanup subscriber disconnected");
      }
      subscribed = false;
    });
    subscriber.on("end", () => {
      if (subscribed) {
        totals.subscriberDisconnects += 1;
        logger.warn("Redis session-cleanup subscriber ended");
      }
      subscribed = false;
    });

    try {
      await subscriber.subscribe(SESSION_REVOKED_CHANNEL);
      subscribed = true;
      hasConnectedOnce = true;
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
    for (const retryTimer of retryTimers.values()) {
      clearTimeout(retryTimer);
    }
    retryTimers.clear();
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

  function getHealth(): SessionCleanupHealth {
    return {
      subscribed,
      reconciling,
      inFlightCleanups: inFlightCleanups.size,
      pendingRetries: retryTimers.size,
      lastReconcileAt,
      lastReconcileDurationMs,
      lastReconcileResult: lastReconcileResult ? { ...lastReconcileResult } : null,
      totals: { ...totals },
    };
  }

  return {
    start,
    stop,
    reconcileNow,
    isSubscribed: () => subscribed,
    getHealth,
    getSubscriberForTest: () => subscriber,
  };
}
