import { afterEach, describe, expect, it } from "bun:test";
import type { ServerConnectionConfig } from "@datagrip/contracts";
import { app } from "../src/app";
import {
  beginManagedTransaction,
  cleanupAllManagedState,
  closeAllPools,
  commitManagedTransaction,
  getConnectionConfig,
  getPgPool,
  prepareValidatedConnectionConfig,
  quoteMysqlIdent,
  quotePgIdent,
  registerConnectionConfig,
  removeConnectionConfig,
  rollbackManagedTransaction,
} from "../src/database";
import {
  clearRateLimitsForTest,
  rateLimitMiddleware,
} from "../src/middleware/rate-limit.middleware";
import { type RedisLike, setRedisClientForTest } from "../src/services/redis.service";
import {
  clearAllSessionsForTest,
  createSession,
  hashSessionToken,
  RedisSessionStore,
  revokeSession,
  rotateSession,
  validateSession,
} from "../src/services/session.service";
import { Hono } from "hono";

const ORIGIN = "http://localhost:3000";

function extractCookieValue(setCookieHeader: string | null): string | null {
  if (!setCookieHeader) return null;
  const match = setCookieHeader.match(/datagrip_session=([^;]+)/);
  return match ? match[1] : null;
}

afterEach(async () => {
  await cleanupAllManagedState();
  await closeAllPools();
  clearAllSessionsForTest();
  clearRateLimitsForTest();
  setRedisClientForTest(null);
});

describe("Session Management & Authentication", () => {
  it("creates, validates, rotates (prevents fixation), expires, and revokes sessions", async () => {
    const s1 = await createSession(60_000);
    expect((await validateSession(s1.rawToken))?.sessionId).toBe(s1.sessionId);

    // Rejects arbitrary client-supplied session IDs (prevents fixation)
    expect(await validateSession("attacker-chosen-session-id-1234567890")).toBeNull();

    // Rotation invalidates the old session and issues a new one
    const s2 = await rotateSession(s1.rawToken, 60_000);
    expect(s2.sessionId).not.toBe(s1.sessionId);
    expect(await validateSession(s1.rawToken)).toBeNull();
    expect((await validateSession(s2.rawToken))?.sessionId).toBe(s2.sessionId);

    // Expiration invalidates the session
    const shortLived = await createSession(5);
    await new Promise((r) => setTimeout(r, 15));
    expect(await validateSession(shortLived.rawToken)).toBeNull();

    // Revocation invalidates session and cleans up owned connections
    const conn: ServerConnectionConfig = {
      id: "sess-revoke-conn",
      name: "Test",
      engine: "postgresql",
      host: "127.0.0.1",
      port: 5432,
      database: "dg_main",
      username: "dg_test",
      password: "secret",
      sslMode: "disable",
    };
    registerConnectionConfig(conn, s2.sessionId);
    expect(getConnectionConfig("sess-revoke-conn", s2.sessionId)?.id).toBe(
      "sess-revoke-conn",
    );
    await revokeSession(s2.rawToken);
    expect(await validateSession(s2.rawToken)).toBeNull();
    expect(getConnectionConfig("sess-revoke-conn", s2.sessionId)).toBeUndefined();
  });

  it("supports RedisSessionStore with hashed tokens, TTL, rotation, and revocation", async () => {
    const kv = new Map<string, { value: string; expiresAt: number }>();
    const mockRedis: RedisLike = {
      async get(key) {
        const entry = kv.get(key);
        if (!entry) return null;
        if (Date.now() >= entry.expiresAt) {
          kv.delete(key);
          return null;
        }
        return entry.value;
      },
      async set(key, value, _mode, duration) {
        kv.set(key, {
          value,
          expiresAt: Date.now() + (duration ?? 60_000),
        });
        return "OK";
      },
      async del(...keys) {
        let count = 0;
        for (const k of keys) {
          if (kv.delete(k)) count++;
        }
        return count;
      },
      async pttl(key) {
        const entry = kv.get(key);
        return entry ? Math.max(1, entry.expiresAt - Date.now()) : -2;
      },
      async incr(key) {
        const cur = Number(kv.get(key)?.value ?? 0) + 1;
        kv.set(key, { value: String(cur), expiresAt: Date.now() + 60_000 });
        return cur;
      },
      async pexpire(key, ms) {
        const entry = kv.get(key);
        if (!entry) return 0;
        entry.expiresAt = Date.now() + ms;
        return 1;
      },
      async ping() {
        return "PONG";
      },
      async quit() {
        return "OK";
      },
    };

    const store = new RedisSessionStore(mockRedis);
    const created = await store.create(60_000);
    expect(kv.has(`datagrip:sess:${created.rawToken}`)).toBe(false);
    expect(kv.has(`datagrip:sess:${hashSessionToken(created.rawToken)}`)).toBe(true);

    const valid = await store.validate(created.rawToken);
    expect(valid?.sessionId).toBe(created.sessionId);

    const rotated = await store.rotate(created.rawToken, 60_000);
    expect(await store.validate(created.rawToken)).toBeNull();
    expect((await store.validate(rotated.rawToken))?.sessionId).toBe(rotated.sessionId);

    await store.revoke(rotated.rawToken);
    expect(await store.validate(rotated.rawToken)).toBeNull();
  });

  it("enforces mandatory sessionId on getConnectionConfig and removeConnectionConfig", async () => {
    const conn: ServerConnectionConfig = {
      id: "mandatory-sess-conn",
      name: "Test",
      engine: "postgresql",
      host: "127.0.0.1",
      port: 5432,
      database: "dg_main",
      username: "dg_test",
      sslMode: "disable",
    };
    registerConnectionConfig(conn, "session-owner");
    expect(() => getConnectionConfig("mandatory-sess-conn", "")).toThrow(/Unauthorized/i);
    await expect(removeConnectionConfig("mandatory-sess-conn", "")).rejects.toThrow(
      /Unauthorized/i,
    );
  });

  it("serves /api/auth/session lifecycle with HttpOnly SameSite=Strict cookies", async () => {
    // Unauthenticated GET returns 401
    const unauth = await app.request("/api/auth/session");
    expect(unauth.status).toBe(401);

    // POST creates session and sets HttpOnly SameSite=Strict cookie
    const created = await app.request("/api/auth/session", {
      method: "POST",
      headers: { Origin: ORIGIN, Host: "localhost:4000" },
    });
    expect(created.status).toBe(200);
    const setCookie = created.headers.get("set-cookie");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Strict");
    const token = extractCookieValue(setCookie);
    expect(token).toBeTruthy();

    // GET with valid cookie returns 200
    const statusRes = await app.request("/api/auth/session", {
      headers: { Cookie: `datagrip_session=${token}` },
    });
    expect(statusRes.status).toBe(200);

    // DELETE revokes session
    const delRes = await app.request("/api/auth/session", {
      method: "DELETE",
      headers: {
        Origin: ORIGIN,
        Host: "localhost:4000",
        Cookie: `datagrip_session=${token}`,
      },
    });
    expect(delRes.status).toBe(200);

    // Subsequent GET returns 401
    const afterRevoke = await app.request("/api/auth/session", {
      headers: { Cookie: `datagrip_session=${token}` },
    });
    expect(afterRevoke.status).toBe(401);
  });
});

describe("Security Regression Suite (10 Mandatory Controls)", () => {
  it("1 & 2 & 10. Blocks unvalidated hostnames, pool creation without pinning, and DNS rebinding", async () => {
    const unvalidated: ServerConnectionConfig = {
      id: "sec-unval",
      name: "Unvalidated",
      engine: "postgresql",
      host: "db.internal.example",
      port: 5432,
      database: "app",
      username: "app",
      sslMode: "disable",
    };

    expect(() => registerConnectionConfig(unvalidated, "s1")).toThrow(
      /resolved and pinned/i,
    );
    expect(() => getPgPool(unvalidated, "app")).toThrow(/resolved and pinned/i);

    // DNS rebinding: if lookup returns a metadata IP alongside a public IP, it rejects
    await expect(
      prepareValidatedConnectionConfig(unvalidated, async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "169.254.169.254", family: 4 },
      ]),
    ).rejects.toThrow(/metadata/i);
  });

  it("3 & 7. Prevents cross-session connection access and never returns secrets in responses", async () => {
    const sA = await createSession();
    const sB = await createSession();

    const conn: ServerConnectionConfig = {
      id: "sec-conn-1",
      name: "Secret DB",
      engine: "postgresql",
      host: "127.0.0.1",
      port: 5432,
      database: "app",
      username: "app_user",
      password: "super-secret-password-123",
      connectionUrl: "postgresql://app_user:super-secret-password-123@127.0.0.1:5432/app",
      sslMode: "disable",
    };
    registerConnectionConfig(conn, sA.sessionId);

    // Session A lists connections -> password & connectionUrl are NOT exposed
    const listA = await app.request("/api/db/connections", {
      headers: { Cookie: `datagrip_session=${sA.rawToken}` },
    });
    expect(listA.status).toBe(200);
    const bodyA = await listA.text();
    expect(bodyA).not.toContain("super-secret-password-123");

    // Session B cannot read or delete Session A's connection
    const getB = await app.request("/api/db/connections/sec-conn-1", {
      headers: { Cookie: `datagrip_session=${sB.rawToken}` },
    });
    expect(getB.status).toBe(403);

    const delB = await app.request("/api/db/connections/sec-conn-1", {
      method: "DELETE",
      headers: {
        Origin: ORIGIN,
        Host: "localhost:4000",
        Cookie: `datagrip_session=${sB.rawToken}`,
      },
    });
    expect(delB.status).toBe(403);
  });

  it("4 & 5. Prevents cross-session query cancellation and cross-session transaction commit/rollback", async () => {
    const sA = await createSession();
    const sB = await createSession();
    const conn: ServerConnectionConfig = {
      id: "sec-tx-conn",
      name: "Mock PG",
      engine: "postgresql",
      host: "127.0.0.1",
      port: 5432,
      database: "app",
      username: "app",
      sslMode: "disable",
    };
    registerConnectionConfig(conn, sA.sessionId);

    // Seed mock PG pool client for transaction
    const g = globalThis as unknown as {
      __datagripApiDbStore?: { pgPools: Map<string, unknown> };
    };
    g.__datagripApiDbStore?.pgPools.set("sec-tx-conn::app", {
      connect: async () => ({
        query: async (sql: string) => {
          if (sql.includes("pg_backend_pid")) return { rows: [{ pid: 999 }] };
          if (sql.includes("SHOW statement_timeout"))
            return { rows: [{ statement_timeout: "0" }] };
          if (sql.includes("SHOW search_path"))
            return { rows: [{ search_path: "public" }] };
          return { rows: [], rowCount: 0, command: "OK" };
        },
        release: () => {},
      }),
      end: async () => {},
    });

    const tx = await beginManagedTransaction({
      config: conn,
      sessionId: sA.sessionId,
      database: "app",
    });

    // Session B cannot commit or rollback Session A's transaction via HTTP
    const commitB = await app.request("/api/db/transaction", {
      method: "POST",
      headers: {
        Origin: ORIGIN,
        Host: "localhost:4000",
        "Content-Type": "application/json",
        Cookie: `datagrip_session=${sB.rawToken}`,
      },
      body: JSON.stringify({ action: "commit", transactionId: tx.transactionId }),
    });
    expect(commitB.status).toBe(403);

    await expect(
      rollbackManagedTransaction(tx.transactionId, sB.sessionId),
    ).rejects.toThrow(/Unauthorized/i);

    await commitManagedTransaction(tx.transactionId, sA.sessionId);

    // Cross-session query cancel returns ok: false
    const cancelB = await app.request("/api/db/query/cancel", {
      method: "POST",
      headers: {
        Origin: ORIGIN,
        Host: "localhost:4000",
        "Content-Type": "application/json",
        Cookie: `datagrip_session=${sB.rawToken}`,
      },
      body: JSON.stringify({ executionId: "non-existent-or-foreign" }),
    });
    expect(cancelB.status).toBe(200);
    expect((await cancelB.json()).ok).toBe(false);
  });

  it("6. Escapes PostgreSQL and MySQL identifiers safely", () => {
    expect(quotePgIdent('users"; DROP TABLE x; --')).toBe(
      '"users""; DROP TABLE x; --"',
    );
    expect(quoteMysqlIdent("users`; DROP TABLE x; --")).toBe(
      "`users``; DROP TABLE x; --`",
    );
  });

  it("8. Protects cookie-authenticated state-changing requests against CSRF", async () => {
    const s = await createSession();

    const missingOrigin = await app.request("/api/db/query", {
      method: "POST",
      headers: {
        Host: "localhost:4000",
        "Content-Type": "application/json",
        Cookie: `datagrip_session=${s.rawToken}`,
      },
      body: JSON.stringify({
        connectionId: "c1",
        database: "db",
        sql: "SELECT 1",
      }),
    });
    expect(missingOrigin.status).toBe(403);

    const evilOrigin = await app.request("/api/db/query", {
      method: "POST",
      headers: {
        Origin: "http://evil.attacker.example",
        Host: "localhost:4000",
        "Content-Type": "application/json",
        Cookie: `datagrip_session=${s.rawToken}`,
      },
      body: JSON.stringify({
        connectionId: "c1",
        database: "db",
        sql: "SELECT 1",
      }),
    });
    expect(evilOrigin.status).toBe(403);
  });

  it("9. Enforces per-session rate limits with 429 and Retry-After", async () => {
    const limitedApp = new Hono();
    limitedApp.use(
      "/limited",
      rateLimitMiddleware({ bucket: "test-bucket", maxRequests: 2, windowMs: 60_000 }),
    );
    limitedApp.get("/limited", (c) => c.json({ ok: true }));

    expect((await limitedApp.request("/limited")).status).toBe(200);
    expect((await limitedApp.request("/limited")).status).toBe(200);
    const third = await limitedApp.request("/limited");
    expect(third.status).toBe(429);
    expect(third.headers.get("Retry-After")).toBeTruthy();
  });

  it("enforces security headers and 2 MB body size limit", async () => {
    const res = await app.request("/health");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");

    const s = await createSession();
    const oversized = await app.request("/api/db/query", {
      method: "POST",
      headers: {
        Origin: ORIGIN,
        Host: "localhost:4000",
        "Content-Type": "application/json",
        "Content-Length": String(3 * 1024 * 1024),
        Cookie: `datagrip_session=${s.rawToken}`,
      },
      body: "{}",
    });
    expect(oversized.status).toBe(413);
  });
});
