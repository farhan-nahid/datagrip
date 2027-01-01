import { afterAll, describe, expect, it } from "bun:test";
import path from "node:path";
import Redis from "ioredis";
import { Pool as PgPool } from "pg";
import { hashSessionToken } from "../../src/services/session.service";

const REDIS_URL = process.env.REDIS_URL?.trim();
const PG_HOST = process.env.PG_TEST_HOST ?? "127.0.0.1";
const PG_PORT = Number(process.env.PG_TEST_PORT ?? 54329);
const PG_DB = process.env.PG_TEST_DB ?? "dg_main";
const PG_USER = process.env.PG_TEST_USER ?? "dg_test";
const PG_PASSWORD = process.env.PG_TEST_PASSWORD ?? "dg_test_password";

const ORIGIN = "http://localhost:3000";
const API_DIR = path.resolve(import.meta.dir, "../..");

function extractCookie(res: Response): string {
  const header = res.headers.get("set-cookie") ?? "";
  const match = header.match(/datagrip_session=([^;]+)/);
  if (!match) throw new Error("Missing datagrip_session cookie");
  return match[1];
}

async function waitForReady(baseUrl: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/health/ready`);
      if (res.ok) {
        const body = (await res.json()) as {
          ok: boolean;
          checks?: { redis?: { ok: boolean } };
        };
        if (body.ok && body.checks?.redis?.ok) {
          return;
        }
      }
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/health/ready`);
}

interface ReadyMemoryStore {
  registeredConnections: number;
  pgPools: number;
  mysqlPools: number;
  activeQueries: number;
  activeTransactions: number;
}

async function getMemoryStore(baseUrl: string): Promise<ReadyMemoryStore> {
  const res = await fetch(`${baseUrl}/health/ready`);
  if (!res.ok) {
    throw new Error(`Unexpected /health/ready status ${res.status}`);
  }
  const body = (await res.json()) as { memoryStore: ReadyMemoryStore };
  return body.memoryStore;
}

async function waitForCondition<T>(
  fn: () => Promise<T>,
  predicate: (val: T) => boolean,
  timeoutMs = 6_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastVal: T | undefined;
  while (Date.now() < deadline) {
    lastVal = await fn();
    if (predicate(lastVal)) {
      return lastVal;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(
    `Condition not met within ${timeoutMs}ms. Last value: ${JSON.stringify(lastVal)}`,
  );
}

async function terminateProcess(
  proc: ReturnType<typeof Bun.spawn>,
  timeoutMs = 3_000,
): Promise<void> {
  if (proc.exitCode !== null) return;
  try {
    proc.kill("SIGTERM");
    const exited = await Promise.race([
      proc.exited.then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs)),
    ]);
    if (!exited && proc.exitCode === null) {
      proc.kill("SIGKILL");
      await Promise.race([
        proc.exited,
        new Promise<void>((resolve) => setTimeout(resolve, 1_000)),
      ]);
    }
  } catch {
    // Process already exited
  }
}

async function readStreamText(
  stream: ReadableStream<Uint8Array> | number | null | undefined,
): Promise<string> {
  if (!stream || typeof stream === "number") return "";
  try {
    return await new Response(stream).text();
  } catch {
    return "";
  }
}

describe("Real Multi-Process Session Invalidation & Resource Cleanup", () => {
  const spawned: ReturnType<typeof Bun.spawn>[] = [];

  afterAll(async () => {
    await Promise.all(spawned.map((proc) => terminateProcess(proc)));
  });

  it("cleans up process-local DB connections and rolls back active transactions across independent OS processes", async () => {
    if (!REDIS_URL) {
      return;
    }

    const portA = 14101;
    const portB = 14102;
    const urlA = `http://127.0.0.1:${portA}`;
    const urlB = `http://127.0.0.1:${portB}`;

    const baseEnv = {
      ...process.env,
      NODE_ENV: "production",
      HOST: "127.0.0.1",
      DATAGRIP_DEPLOYMENT_MODE: "distributed",
      REDIS_URL,
      DATAGRIP_CORS_ORIGINS: ORIGIN,
      DATAGRIP_BLOCK_PRIVATE_NETWORKS: "false",
      LOG_LEVEL: "warn",
    };

    const procA = Bun.spawn([process.execPath, "run", "src/index.ts"], {
      cwd: API_DIR,
      env: { ...baseEnv, PORT: String(portA) },
      stdout: "pipe",
      stderr: "pipe",
    });
    spawned.push(procA);
    const procB = Bun.spawn([process.execPath, "run", "src/index.ts"], {
      cwd: API_DIR,
      env: { ...baseEnv, PORT: String(portB) },
      stdout: "pipe",
      stderr: "pipe",
    });
    spawned.push(procB);

    const redisAdmin = new Redis(REDIS_URL);
    const pgAdmin = new PgPool({
      host: PG_HOST,
      port: PG_PORT,
      database: PG_DB,
      user: PG_USER,
      password: PG_PASSWORD,
      ssl: false,
      max: 1,
    });
    const tableName = `mp_tx_cleanup_${Date.now()}`;
    const createdTokens: string[] = [];
    let testFailed = false;

    try {
      await Promise.all([waitForReady(urlA, 10_000), waitForReady(urlB, 10_000)]);
      // Allow Pub/Sub subscription handshake to complete on both processes
      await new Promise((r) => setTimeout(r, 200));

      // 1. Create Session A and Session B on Process A
      const sARes = await fetch(`${urlA}/api/auth/session`, {
        method: "POST",
        headers: { Origin: ORIGIN },
      });
      expect(sARes.status).toBe(200);
      const tokenA = extractCookie(sARes);
      createdTokens.push(tokenA);

      const sBRes = await fetch(`${urlA}/api/auth/session`, {
        method: "POST",
        headers: { Origin: ORIGIN },
      });
      expect(sBRes.status).toBe(200);
      const tokenB = extractCookie(sBRes);
      createdTokens.push(tokenB);

      // 2. Register independent PostgreSQL connections for Session A and Session B on Process A
      const connAId = `mp-conn-a-${Date.now()}`;
      const connBId = `mp-conn-b-${Date.now()}`;

      const regA = await fetch(`${urlA}/api/db/connections`, {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          "Content-Type": "application/json",
          Cookie: `datagrip_session=${tokenA}`,
        },
        body: JSON.stringify({
          action: "connect",
          config: {
            id: connAId,
            name: "MP Conn A",
            engine: "postgresql",
            host: PG_HOST,
            port: PG_PORT,
            database: PG_DB,
            username: PG_USER,
            password: PG_PASSWORD,
            sslMode: "disable",
          },
        }),
      });
      expect(regA.status).toBe(200);

      const regB = await fetch(`${urlA}/api/db/connections`, {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          "Content-Type": "application/json",
          Cookie: `datagrip_session=${tokenB}`,
        },
        body: JSON.stringify({
          action: "connect",
          config: {
            id: connBId,
            name: "MP Conn B",
            engine: "postgresql",
            host: PG_HOST,
            port: PG_PORT,
            database: PG_DB,
            username: PG_USER,
            password: PG_PASSWORD,
            sslMode: "disable",
          },
        }),
      });
      expect(regB.status).toBe(200);

      // Create test table via Session B
      const createTbl = await fetch(`${urlA}/api/db/query`, {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          "Content-Type": "application/json",
          Cookie: `datagrip_session=${tokenB}`,
        },
        body: JSON.stringify({
          connectionId: connBId,
          database: PG_DB,
          sql: `CREATE TABLE IF NOT EXISTS "${tableName}" (val TEXT NOT NULL)`,
        }),
      });
      expect(createTbl.status).toBe(200);

      // 3. Begin an active transaction on Process A for Session A and insert an uncommitted row
      const beginRes = await fetch(`${urlA}/api/db/transaction`, {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          "Content-Type": "application/json",
          Cookie: `datagrip_session=${tokenA}`,
        },
        body: JSON.stringify({
          action: "begin",
          connectionId: connAId,
          database: PG_DB,
        }),
      });
      expect(beginRes.status).toBe(200);
      const beginBody = (await beginRes.json()) as {
        transactionId: string;
      };
      const txId = beginBody.transactionId;
      expect(typeof txId).toBe("string");

      const insertRes = await fetch(`${urlA}/api/db/query`, {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          "Content-Type": "application/json",
          Cookie: `datagrip_session=${tokenA}`,
        },
        body: JSON.stringify({
          connectionId: connAId,
          database: PG_DB,
          transactionId: txId,
          sql: `INSERT INTO "${tableName}" (val) VALUES ('uncommitted_from_a')`,
        }),
      });
      expect(insertRes.status).toBe(200);

      const beforeStats = await getMemoryStore(urlA);
      expect(beforeStats.registeredConnections).toBe(2);
      expect(beforeStats.activeTransactions).toBe(1);

      // 4. Revoke Session A on Process B -> Process A must receive Pub/Sub & clean up Session A only
      const revokeARes = await fetch(`${urlB}/api/auth/session`, {
        method: "DELETE",
        headers: {
          Origin: ORIGIN,
          Cookie: `datagrip_session=${tokenA}`,
        },
      });
      expect(revokeARes.status).toBe(200);

      const afterRevokeA = await waitForCondition(
        () => getMemoryStore(urlA),
        (s) => s.registeredConnections === 1 && s.activeTransactions === 0,
      );
      expect(afterRevokeA.registeredConnections).toBe(1);
      expect(afterRevokeA.activeTransactions).toBe(0);

      // Verify Session A's uncommitted insert was rolled back and Session B still works on Process A
      const checkRows = await fetch(`${urlA}/api/db/query`, {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          "Content-Type": "application/json",
          Cookie: `datagrip_session=${tokenB}`,
        },
        body: JSON.stringify({
          connectionId: connBId,
          database: PG_DB,
          sql: `SELECT val FROM "${tableName}"`,
        }),
      });
      expect(checkRows.status).toBe(200);
      const checkBody = (await checkRows.json()) as {
        result: { rows: Array<{ val: string }> };
      };
      expect(checkBody.result.rows).toHaveLength(0);

      // Drop temp table before testing subscriber disconnect
      await fetch(`${urlA}/api/db/query`, {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          "Content-Type": "application/json",
          Cookie: `datagrip_session=${tokenB}`,
        },
        body: JSON.stringify({
          connectionId: connBId,
          database: PG_DB,
          sql: `DROP TABLE IF EXISTS "${tableName}"`,
        }),
      });

      // 5. Sever Pub/Sub subscriber connections on Redis, then revoke Session B on Process B.
      // Process A misses the Pub/Sub message while disconnected, reconnects, and reconciles.
      await redisAdmin.call("CLIENT", "KILL", "TYPE", "pubsub");
      await new Promise((r) => setTimeout(r, 50));

      const revokeBRes = await fetch(`${urlB}/api/auth/session`, {
        method: "DELETE",
        headers: {
          Origin: ORIGIN,
          Cookie: `datagrip_session=${tokenB}`,
        },
      });
      expect(revokeBRes.status).toBe(200);

      const afterReconcile = await waitForCondition(
        () => getMemoryStore(urlA),
        (s) => s.registeredConnections === 0 && s.pgPools === 0,
        8_000,
      );
      expect(afterReconcile.registeredConnections).toBe(0);
      expect(afterReconcile.pgPools).toBe(0);
    } catch (err) {
      testFailed = true;
      throw err;
    } finally {
      await Promise.all([terminateProcess(procA), terminateProcess(procB)]);
      if (testFailed) {
        const [outA, errA, outB, errB] = await Promise.all([
          readStreamText(procA.stdout),
          readStreamText(procA.stderr),
          readStreamText(procB.stdout),
          readStreamText(procB.stderr),
        ]);
        console.error("Multi-process test failed. Child process output:", {
          procA: { stdout: outA.slice(-2000), stderr: errA.slice(-2000) },
          procB: { stdout: outB.slice(-2000), stderr: errB.slice(-2000) },
        });
      }
      await pgAdmin.query(`DROP TABLE IF EXISTS "${tableName}"`).catch(() => {});
      await pgAdmin.end().catch(() => {});
      if (createdTokens.length > 0) {
        const keysToDelete = createdTokens.flatMap((token) => {
          const hash = hashSessionToken(token);
          return [`datagrip:sess:${hash}`, `datagrip:sess:revoked:${hash}`];
        });
        await redisAdmin.del(...keysToDelete).catch(() => {});
      }
      await redisAdmin.quit().catch(() => {});
    }
  });
});
