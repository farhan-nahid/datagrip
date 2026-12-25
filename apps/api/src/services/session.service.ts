import crypto from "node:crypto";
import {
  removeConnectionsForSessionInternal,
  rollbackTransactionsForSessionInternal,
} from "../database";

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

interface GlobalSessionStore {
  sessions: Map<string, SessionRecord>;
}

const globalForSessions = globalThis as unknown as {
  __datagripApiSessionStore?: GlobalSessionStore;
};

const sessionStore: GlobalSessionStore = globalForSessions.__datagripApiSessionStore ?? {
  sessions: new Map<string, SessionRecord>(),
};

if (!globalForSessions.__datagripApiSessionStore) {
  globalForSessions.__datagripApiSessionStore = sessionStore;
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

export function createSession(ttlMs?: number): SessionRecord {
  const now = Date.now();
  const effectiveTtl = resolveSessionTtlMs(ttlMs);
  const record: SessionRecord = {
    sessionId: crypto.randomBytes(32).toString("base64url"),
    csrfToken: crypto.randomBytes(24).toString("base64url"),
    createdAt: now,
    lastAccessedAt: now,
    expiresAt: now + effectiveTtl,
    revoked: false,
  };
  sessionStore.sessions.set(record.sessionId, record);
  return record;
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

export function validateSession(token: string | undefined | null): SessionRecord | null {
  if (!isWellFormedSessionToken(token)) {
    return null;
  }
  const record = sessionStore.sessions.get(token);
  if (!record) {
    return null;
  }
  if (record.revoked) {
    sessionStore.sessions.delete(token);
    return null;
  }
  const now = Date.now();
  if (now >= record.expiresAt) {
    record.revoked = true;
    sessionStore.sessions.delete(token);
    void cleanupSessionResources(record.sessionId);
    return null;
  }
  record.lastAccessedAt = now;
  return record;
}

export async function revokeSession(token: string | undefined | null): Promise<boolean> {
  if (!isWellFormedSessionToken(token)) {
    return false;
  }
  const record = sessionStore.sessions.get(token);
  if (!record) {
    return false;
  }
  record.revoked = true;
  sessionStore.sessions.delete(token);
  await cleanupSessionResources(record.sessionId);
  return true;
}

export async function rotateSession(
  oldToken: string | undefined | null,
  ttlMs?: number,
): Promise<SessionRecord> {
  if (oldToken) {
    await revokeSession(oldToken);
  }
  return createSession(ttlMs);
}

export async function cleanupExpiredSessions(): Promise<number> {
  const now = Date.now();
  const expiredIds: string[] = [];
  for (const [id, record] of sessionStore.sessions.entries()) {
    if (record.revoked || now >= record.expiresAt) {
      record.revoked = true;
      sessionStore.sessions.delete(id);
      expiredIds.push(id);
    }
  }
  await Promise.all(expiredIds.map((id) => cleanupSessionResources(id)));
  return expiredIds.length;
}

export function getSessionStats(): { activeSessions: number } {
  return { activeSessions: sessionStore.sessions.size };
}

export function clearAllSessionsForTest(): void {
  sessionStore.sessions.clear();
}
