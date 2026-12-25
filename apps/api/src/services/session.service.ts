import crypto from "node:crypto";
import { HTTPException } from "hono/http-exception";
import { isDistributedMode } from "../config/deployment";
import {
  removeConnectionsForSessionInternal,
  rollbackTransactionsForSessionInternal,
} from "../database";
import { getRedisClient, type RedisLike } from "./redis.service";
import { publishSessionInvalidation } from "./session-cleanup.service";

export const SESSION_COOKIE_NAME = "datagrip_session";
export const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{24,128}$/;

export interface SessionRecord {
  sessionId: string;
  csrfToken: string;
  createdAt: number;
  lastAccessedAt: number;
  expiresAt: number;
  revoked: boolean;
}

export interface SessionStoreAdapter {
  create(ttlMs: number): Promise<SessionRecord>;
  validate(token: string): Promise<SessionRecord | null>;
  revoke(token: string): Promise<boolean>;
  rotate(oldToken: string | undefined | null, ttlMs: number): Promise<SessionRecord>;
}

interface GlobalSessionStore {
  sessions: Map<string, SessionRecord>;
}

const globalForSessions = globalThis as unknown as {
  __datagripApiSessionStore?: GlobalSessionStore;
};

const memoryStore: GlobalSessionStore = globalForSessions.__datagripApiSessionStore ?? {
  sessions: new Map<string, SessionRecord>(),
};

if (!globalForSessions.__datagripApiSessionStore) {
  globalForSessions.__datagripApiSessionStore = memoryStore;
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function resolveSessionTtlMs(overrideMs?: number): number {
  if (typeof overrideMs === "number" && Number.isFinite(overrideMs) && overrideMs > 0) {
    return Math.floor(overrideMs);
  }
  const raw = process.env.DATAGRIP_SESSION_TTL_MS?.trim();
  if (raw && /^\d+$/.test(raw)) {
    const parsed = Number(raw);
    if (Number.isSafeInteger(parsed) && parsed >= 1_000) {
      return parsed;
    }
  }
  return DEFAULT_SESSION_TTL_MS;
}

export function isWellFormedSessionToken(
  token: string | undefined | null,
): token is string {
  return typeof token === "string" && SESSION_TOKEN_PATTERN.test(token);
}

export async function cleanupSessionResources(sessionId: string): Promise<void> {
  await rollbackTransactionsForSessionInternal(sessionId).catch(() => {});
  await removeConnectionsForSessionInternal(sessionId).catch(() => {});
}

function buildNewSessionRecord(ttlMs: number): {
  rawToken: string;
  record: SessionRecord;
} {
  const now = Date.now();
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const sessionKeyId = hashSessionToken(rawToken);
  const record: SessionRecord = {
    // Store the hashed identifier as the internal ownership key so raw tokens
    // are never persisted in Redis or leaked into process-local maps.
    sessionId: sessionKeyId,
    csrfToken: crypto.randomBytes(24).toString("base64url"),
    createdAt: now,
    lastAccessedAt: now,
    expiresAt: now + ttlMs,
    revoked: false,
  };
  return { rawToken, record };
}

class InMemorySessionStore implements SessionStoreAdapter {
  async create(ttlMs: number): Promise<SessionRecord & { rawToken: string }> {
    const { rawToken, record } = buildNewSessionRecord(ttlMs);
    memoryStore.sessions.set(record.sessionId, record);
    return { ...record, rawToken };
  }

  async validate(token: string): Promise<SessionRecord | null> {
    if (!isWellFormedSessionToken(token)) return null;
    const key = hashSessionToken(token);
    const record = memoryStore.sessions.get(key);
    if (!record) return null;
    if (record.revoked) {
      memoryStore.sessions.delete(key);
      return null;
    }
    const now = Date.now();
    if (now >= record.expiresAt) {
      record.revoked = true;
      memoryStore.sessions.delete(key);
      void cleanupSessionResources(record.sessionId);
      return null;
    }
    record.lastAccessedAt = now;
    return record;
  }

  async revoke(token: string): Promise<boolean> {
    if (!isWellFormedSessionToken(token)) return false;
    const key = hashSessionToken(token);
    const record = memoryStore.sessions.get(key);
    if (!record) return false;
    record.revoked = true;
    memoryStore.sessions.delete(key);
    await cleanupSessionResources(record.sessionId);
    return true;
  }

  async rotate(
    oldToken: string | undefined | null,
    ttlMs: number,
  ): Promise<SessionRecord & { rawToken: string }> {
    if (oldToken) {
      await this.revoke(oldToken);
    }
    return this.create(ttlMs);
  }
}

export class RedisSessionStore implements SessionStoreAdapter {
  constructor(private readonly redis: RedisLike) {}

  private keyFor(tokenHash: string): string {
    return `datagrip:sess:${tokenHash}`;
  }

  private revokedKeyFor(tokenHash: string): string {
    return `datagrip:sess:revoked:${tokenHash}`;
  }

  async create(ttlMs: number): Promise<SessionRecord & { rawToken: string }> {
    const { rawToken, record } = buildNewSessionRecord(ttlMs);
    await this.redis.set(
      this.keyFor(record.sessionId),
      JSON.stringify(record),
      "PX",
      ttlMs,
    );
    return { ...record, rawToken };
  }

  async validate(token: string): Promise<SessionRecord | null> {
    if (!isWellFormedSessionToken(token)) return null;
    const tokenHash = hashSessionToken(token);
    const [raw, revokedFlag] = await Promise.all([
      this.redis.get(this.keyFor(tokenHash)),
      this.redis.get(this.revokedKeyFor(tokenHash)),
    ]);
    if (revokedFlag || !raw) {
      return null;
    }
    let record: SessionRecord;
    try {
      record = JSON.parse(raw) as SessionRecord;
    } catch {
      return null;
    }
    const now = Date.now();
    if (record.revoked || now >= record.expiresAt) {
      await this.redis.del(this.keyFor(tokenHash));
      await publishSessionInvalidation(this.redis, tokenHash, "expired");
      void cleanupSessionResources(record.sessionId);
      return null;
    }
    record.lastAccessedAt = now;
    const remainingMs = Math.max(1_000, record.expiresAt - now);
    await this.redis.set(
      this.keyFor(tokenHash),
      JSON.stringify(record),
      "PX",
      remainingMs,
    );
    return record;
  }

  async revoke(token: string): Promise<boolean> {
    if (!isWellFormedSessionToken(token)) return false;
    const tokenHash = hashSessionToken(token);
    const key = this.keyFor(tokenHash);
    const raw = await this.redis.get(key);
    const pttl = raw ? await this.redis.pttl(key) : 0;
    const deleted = await this.redis.del(key);
    const tombstoneMs = pttl > 0 ? pttl : DEFAULT_SESSION_TTL_MS;
    await this.redis.set(this.revokedKeyFor(tokenHash), "1", "PX", tombstoneMs);
    await publishSessionInvalidation(this.redis, tokenHash, "revoked");
    await cleanupSessionResources(tokenHash);
    return deleted > 0;
  }

  async rotate(
    oldToken: string | undefined | null,
    ttlMs: number,
  ): Promise<SessionRecord & { rawToken: string }> {
    if (oldToken) {
      await this.revoke(oldToken);
    }
    return this.create(ttlMs);
  }
}

const inMemoryAdapter = new InMemorySessionStore();

function resolveAdapter(): InMemorySessionStore | RedisSessionStore {
  const redisUrl = process.env.REDIS_URL?.trim();
  const mustUseRedis =
    process.env.NODE_ENV === "production" ||
    isDistributedMode(process.env.DATAGRIP_DEPLOYMENT_MODE) ||
    Boolean(redisUrl);

  if (mustUseRedis) {
    const client = getRedisClient(redisUrl);
    if (!client) {
      throw new HTTPException(503, {
        message: "Distributed session store (Redis) is unavailable.",
      });
    }
    return new RedisSessionStore(client);
  }
  return inMemoryAdapter;
}

export async function createSession(
  ttlMs?: number,
): Promise<SessionRecord & { rawToken: string }> {
  return resolveAdapter().create(resolveSessionTtlMs(ttlMs));
}

export async function validateSession(
  token: string | undefined | null,
): Promise<SessionRecord | null> {
  if (!isWellFormedSessionToken(token)) return null;
  try {
    return await resolveAdapter().validate(token);
  } catch (error) {
    if (error instanceof HTTPException) throw error;
    throw new HTTPException(503, {
      message: "Session validation failed: session store unavailable.",
    });
  }
}

export async function revokeSession(token: string | undefined | null): Promise<boolean> {
  if (!isWellFormedSessionToken(token)) return false;
  try {
    return await resolveAdapter().revoke(token);
  } catch (error) {
    if (error instanceof HTTPException) throw error;
    throw new HTTPException(503, {
      message: "Session revocation failed: session store unavailable.",
    });
  }
}

export async function rotateSession(
  oldToken: string | undefined | null,
  ttlMs?: number,
): Promise<SessionRecord & { rawToken: string }> {
  try {
    return await resolveAdapter().rotate(oldToken, resolveSessionTtlMs(ttlMs));
  } catch (error) {
    if (error instanceof HTTPException) throw error;
    throw new HTTPException(503, {
      message: "Session rotation failed: session store unavailable.",
    });
  }
}

export async function cleanupExpiredSessions(): Promise<number> {
  const now = Date.now();
  const expiredIds: string[] = [];
  for (const [id, record] of memoryStore.sessions.entries()) {
    if (record.revoked || now >= record.expiresAt) {
      record.revoked = true;
      memoryStore.sessions.delete(id);
      expiredIds.push(id);
    }
  }
  await Promise.all(expiredIds.map((id) => cleanupSessionResources(id)));
  return expiredIds.length;
}

export function getSessionStats(): { activeSessions: number; store: "redis" | "memory" } {
  const usesRedis =
    process.env.NODE_ENV === "production" ||
    isDistributedMode(process.env.DATAGRIP_DEPLOYMENT_MODE) ||
    Boolean(process.env.REDIS_URL?.trim());
  return {
    activeSessions: memoryStore.sessions.size,
    store: usesRedis ? "redis" : "memory",
  };
}

export function clearAllSessionsForTest(): void {
  memoryStore.sessions.clear();
}
