import type { PoolConnection } from "mysql2/promise";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ServerConnectionConfig } from "@/lib/database/adapters/database-adapter";
import {
  getConnectionConfig,
  getMysqlPool,
  getPgPool,
  getPoolConfigDefaults,
  registerConnectionConfig,
  removeConnectionConfig,
} from "@/lib/database/connection-manager";
import {
  beginManagedTransaction,
  cancelActiveQuery,
  commitManagedTransaction,
  executeManagedQuery,
  rollbackManagedTransaction,
  rollbackTransactionsForConnection,
  TRANSACTION_MAX_IDLE_MS,
} from "@/lib/database/execution-manager";

const PG_CONFIG: ServerConnectionConfig = {
  id: "p9-pg-18",
  name: "Hardening PG 18",
  engine: "postgresql",
  host: "127.0.0.1",
  port: 54329,
  database: "dg_main",
  username: "dg_test",
  password: "dg_test_password",
  sslMode: "disable",
};

const MYSQL_CONFIG: ServerConnectionConfig = {
  id: "p9-mysql-8",
  name: "Hardening MySQL 8",
  engine: "mysql",
  host: "127.0.0.1",
  port: 33069,
  database: "dg_main",
  username: "root",
  password: "dg_root_password",
  sslMode: "disable",
};

const MARIADB_CONFIG: ServerConnectionConfig = {
  id: "p9-mariadb-11",
  name: "Hardening MariaDB 11",
  engine: "mariadb",
  host: "127.0.0.1",
  port: 33079,
  database: "dg_main",
  username: "root",
  password: "dg_root_password",
  sslMode: "disable",
};

const SESSION_A = "session-hardening-alpha-1234";
const SESSION_B = "session-hardening-bravo-1234";

// A deliberately expensive SELECT for MySQL/MariaDB timeout and cancel tests.
// (SLEEP() returns normally when interrupted by max_execution_time or KILL QUERY.)
const SLOW_MYSQL_SQL =
  "SELECT COUNT(*) AS n FROM information_schema.columns a, information_schema.columns b, information_schema.columns c;";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pollUntil(
  predicate: () => Promise<boolean>,
  timeoutMs = 4000,
  intervalMs = 25,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate().catch(() => false)) return;
    await delay(intervalMs);
  }
  throw new Error("Timed out waiting for condition");
}

async function withHeldPgClients<T>(fn: () => Promise<T>): Promise<T> {
  const pool = getPgPool(PG_CONFIG, "dg_main");
  const holdCount = Math.max(0, getPoolConfigDefaults().maxConnections - 1);
  const held: PoolClient[] = [];
  try {
    for (let i = 0; i < holdCount; i++) held.push(await pool.connect());
    return await fn();
  } finally {
    for (const client of held) client.release();
  }
}

async function withHeldMysqlConnections<T>(
  config: ServerConnectionConfig,
  fn: () => Promise<T>,
): Promise<T> {
  const pool = getMysqlPool(config, "dg_main");
  const holdCount = Math.max(0, getPoolConfigDefaults().maxConnections - 1);
  const held: PoolConnection[] = [];
  try {
    for (let i = 0; i < holdCount; i++) held.push(await pool.getConnection());
    return await fn();
  } finally {
    for (const connection of held) connection.release();
  }
}

interface TestActiveQueryEntry {
  executionId: string;
  sessionId: string;
  connectionId: string;
  database: string;
  engine: "postgresql" | "mysql" | "mariadb";
  backendPid?: number;
  mysqlThreadId?: number;
  cancelled: boolean;
  cancelRequested: boolean;
  config: ServerConnectionConfig;
}

function getActiveQueryMap(): Map<string, TestActiveQueryEntry> {
  const store = (
    globalThis as unknown as {
      __datagripExecStore?: { activeQueries: Map<string, TestActiveQueryEntry> };
    }
  ).__datagripExecStore;
  if (!store) throw new Error("Execution store is not initialized");
  return store.activeQueries;
}

async function waitForActiveQuery(executionId: string): Promise<void> {
  await pollUntil(async () => getActiveQueryMap().has(executionId), 3000, 10);
}

describe("Database Timeout, Cancellation, and Transaction Hardening", () => {
  beforeAll(() => {
    registerConnectionConfig(PG_CONFIG, SESSION_A);
    registerConnectionConfig(MYSQL_CONFIG, SESSION_A);
    registerConnectionConfig(MARIADB_CONFIG, SESSION_A);
  });

  afterAll(async () => {
    await removeConnectionConfig(PG_CONFIG.id, SESSION_A).catch(() => {});
    await removeConnectionConfig(MYSQL_CONFIG.id, SESSION_A).catch(() => {});
    await removeConnectionConfig(MARIADB_CONFIG.id, SESSION_A).catch(() => {});
  });

  describe("PostgreSQL timeout and cancellation isolation", () => {
    it("restores statement_timeout and search_path on the same pooled connection", async () => {
      await withHeldPgClients(async () => {
        const queryState = () =>
          executeManagedQuery({
            config: PG_CONFIG,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: "SELECT current_setting('statement_timeout') AS statement_timeout, current_setting('search_path') AS search_path;",
          });

        const base = await queryState();
        const baseTimeout = String(base.rows[0].statement_timeout);
        const baseSearchPath = String(base.rows[0].search_path);
        expect(baseTimeout).toBe("30s");

        await expect(
          executeManagedQuery({
            config: PG_CONFIG,
            sessionId: SESSION_A,
            database: "dg_main",
            schema: "public",
            sql: "SELECT pg_sleep(2);",
            timeoutMs: 500,
          }),
        ).rejects.toThrow(/timeout/i);

        const after = await queryState();
        expect(after.rows[0].statement_timeout).toBe(baseTimeout);
        expect(after.rows[0].search_path).toBe(baseSearchPath);

        // If the 500ms timeout leaked, this 700ms sleep would fail.
        const slowButAllowed = await executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
          schema: "public",
          sql: "SELECT pg_sleep(0.7);",
        });
        expect(slowButAllowed.rowCount).toBe(1);
      });
    });

    it("isolates transaction-local timeouts per statement and rejects commits of aborted transactions", async () => {
      const tx = await beginManagedTransaction({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        schema: "public",
      });
      try {
        const first = await executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
          sql: "SELECT pg_sleep(0.1);",
          transactionId: tx.transactionId,
          timeoutMs: 500,
        });
        expect(first.rowCount).toBe(1);

        // Must use the captured base timeout, not the previous 500ms value.
        const second = await executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
          sql: "SELECT pg_sleep(0.7);",
          transactionId: tx.transactionId,
        });
        expect(second.rowCount).toBe(1);

        await expect(
          executeManagedQuery({
            config: PG_CONFIG,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: "SELECT pg_sleep(2);",
            transactionId: tx.transactionId,
            timeoutMs: 500,
          }),
        ).rejects.toThrow(/timeout/i);

        // A failed statement aborts a PostgreSQL transaction. COMMIT turns
        // into ROLLBACK and must report failure instead of "committed".
        await expect(
          commitManagedTransaction(tx.transactionId, SESSION_A),
        ).rejects.toThrow(/aborted/i);

        await expect(
          executeManagedQuery({
            config: PG_CONFIG,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: "SELECT 1;",
            transactionId: tx.transactionId,
          }),
        ).rejects.toThrow(/not active/i);
      } finally {
        await rollbackManagedTransaction(tx.transactionId, SESSION_A).catch(() => {});
      }
    });

    it("maps real pg_cancel_backend cancellation and keeps the pool healthy", async () => {
      const executionId = `p9-cancel-pg-${Date.now()}`;
      const running = executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT pg_sleep(5);",
        executionId,
      });
      const runningRejected = expect(running).rejects.toThrow(/Query cancelled by user/);
      let settled = false;
      try {
        await waitForActiveQuery(executionId);
        await delay(100);
        const cancelResult = await cancelActiveQuery(executionId, SESSION_A);
        expect(cancelResult.ok).toBe(true);
        expect(cancelResult.message).toMatch(/Cancelled PostgreSQL/);
        await runningRejected;
        settled = true;
      } finally {
        if (!settled) {
          await cancelActiveQuery(executionId, SESSION_A).catch(() => {});
          await runningRejected.catch(() => {});
        }
      }

      const after = await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT 1 AS alive;",
      });
      expect(after.rows[0].alive).toBe(1);
    });

    it("handles simultaneous cancel and timeout truthfully without leaking connections", async () => {
      for (let i = 0; i < 4; i++) {
        const executionId = `p9-race-pg-${Date.now()}-${i}`;
        const running = executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
          sql: "SELECT pg_sleep(2);",
          executionId,
          timeoutMs: 500,
        });
        running.catch(() => {});
        await waitForActiveQuery(executionId);
        const canceling = delay(460).then(() =>
          cancelActiveQuery(executionId, SESSION_A),
        );
        const [settled, cancelSettled] = await Promise.allSettled([running, canceling]);
        expect(settled.status).toBe("rejected");
        if (settled.status === "rejected") {
          expect(String(settled.reason?.message ?? settled.reason)).toMatch(
            /Query cancelled by user|statement timeout|canceling statement/i,
          );
        }
        expect(cancelSettled.status).toBe("fulfilled");
        if (cancelSettled.status === "fulfilled") {
          const res = cancelSettled.value;
          if (res.ok) {
            expect(res.message).toMatch(/Cancelled PostgreSQL/);
          } else {
            expect(res.message).toMatch(/already completed|did not accept|in progress/i);
          }
        }

        const alive = await executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
          sql: "SELECT 1 AS alive;",
        });
        expect(alive.rows[0].alive).toBe(1);
      }
    });

    it("reports cancellation failures truthfully for unknown, completed, unauthorized, and rejected backend searches", async () => {
      expect(await cancelActiveQuery(`missing-${Date.now()}`, SESSION_A)).toEqual({
        ok: false,
        message: "Query already completed or not found.",
      });

      const completedId = `p9-completed-pg-${Date.now()}`;
      await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT pg_sleep(0.15);",
        executionId: completedId,
      });
      const completedCancel = await cancelActiveQuery(completedId, SESSION_A);
      expect(completedCancel.ok).toBe(false);
      expect(completedCancel.message).toMatch(/already completed or not found/i);

      const ownedId = `p9-unauthorized-pg-${Date.now()}`;
      const owned = executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT pg_sleep(2);",
        executionId: ownedId,
      });
      const ownedRejected = expect(owned).rejects.toThrow(/Query cancelled by user/);
      let ownedSettled = false;
      try {
        await waitForActiveQuery(ownedId);
        await delay(100);
        await expect(cancelActiveQuery(ownedId, SESSION_B)).rejects.toThrow(
          /Unauthorized/i,
        );
        const ownedCancel = await cancelActiveQuery(ownedId, SESSION_A);
        expect(ownedCancel.ok, JSON.stringify(ownedCancel)).toBe(true);
        await ownedRejected;
        ownedSettled = true;
      } finally {
        if (!ownedSettled) {
          await cancelActiveQuery(ownedId, SESSION_A).catch(() => {});
          await ownedRejected.catch(() => {});
        }
      }

      const activeQueries = getActiveQueryMap();
      const fakeId = `p9-rejected-pg-${Date.now()}`;
      activeQueries.set(fakeId, {
        executionId: fakeId,
        sessionId: SESSION_A,
        connectionId: PG_CONFIG.id,
        database: "dg_main",
        engine: "postgresql",
        backendPid: 999_999_999,
        cancelled: false,
        cancelRequested: false,
        config: PG_CONFIG,
      });
      try {
        const rejected = await cancelActiveQuery(fakeId, SESSION_A);
        expect(rejected.ok).toBe(false);
        expect(rejected.message).toMatch(/did not accept cancellation/i);
      } finally {
        activeQueries.delete(fakeId);
      }
    });
  });

  describe("PostgreSQL transaction ownership, connection loss, and abandoned cleanup", () => {
    it("enforces ownership and destroys a transaction when its connection is lost", async () => {
      const tx = await beginManagedTransaction({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
      });
      await expect(
        executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_B,
          database: "dg_main",
          sql: "SELECT 1;",
          transactionId: tx.transactionId,
        }),
      ).rejects.toThrow(/unauthorized/i);
      await expect(commitManagedTransaction(tx.transactionId, SESSION_B)).rejects.toThrow(
        /Unauthorized/i,
      );
      await expect(
        rollbackManagedTransaction(tx.transactionId, SESSION_B),
      ).rejects.toThrow(/Unauthorized/i);

      const stillOwned = await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT 1 AS ok;",
        transactionId: tx.transactionId,
      });
      expect(stillOwned.rows[0].ok).toBe(1);

      await expect(
        executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
          sql: "SELECT pg_terminate_backend(pg_backend_pid());",
          transactionId: tx.transactionId,
        }),
      ).rejects.toThrow();

      await expect(commitManagedTransaction(tx.transactionId, SESSION_A)).rejects.toThrow(
        /No active transaction/i,
      );

      const alive = await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT 1 AS alive;",
      });
      expect(alive.rows[0].alive).toBe(1);
    });

    it("destroys standalone clients after connection-loss errors", async () => {
      await expect(
        executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
          sql: "SELECT pg_terminate_backend(pg_backend_pid());",
        }),
      ).rejects.toThrow();
      const alive = await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT 1 AS alive;",
      });
      expect(alive.rows[0].alive).toBe(1);
    });

    it("auto-rolls back an abandoned transaction after the real 10-minute idle window with fake timers", async () => {
      await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "DROP TABLE IF EXISTS public.p9_cleanup;",
      });
      await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "CREATE TABLE public.p9_cleanup (id int PRIMARY KEY);",
      });
      // Warm a pooled connection before switching timers.
      await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT 1;",
      });

      let txId: string | null = null;
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        const tx = await beginManagedTransaction({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
        });
        txId = tx.transactionId;
        await executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
          sql: "INSERT INTO public.p9_cleanup (id) VALUES (1);",
          transactionId: txId,
        });

        await vi.advanceTimersByTimeAsync(9 * 60 * 1000);
        const activeAtNine = await executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
          sql: "SELECT 1 AS active;",
          transactionId: txId,
        });
        expect(activeAtNine.rows[0].active).toBe(1);

        // Activity resets the idle timer.
        await vi.advanceTimersByTimeAsync(9 * 60 * 1000);
        const activeAfterReset = await executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
          sql: "SELECT 1 AS active;",
          transactionId: txId,
        });
        expect(activeAfterReset.rows[0].active).toBe(1);

        await vi.advanceTimersByTimeAsync(TRANSACTION_MAX_IDLE_MS);
      } finally {
        vi.useRealTimers();
      }

      await pollUntil(async () => {
        try {
          await executeManagedQuery({
            config: PG_CONFIG,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: "SELECT 1;",
            transactionId: txId!,
          });
          return false;
        } catch (error) {
          return /not active|unauthorized/i.test(
            error instanceof Error ? error.message : String(error),
          );
        }
      });

      const idle = await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = 'dg_main' AND usename = 'dg_test' AND state = 'idle in transaction';",
      });
      expect(Number(idle.rows[0].n)).toBe(0);

      await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "DROP TABLE IF EXISTS public.p9_cleanup;",
      });
    });

    it("rolls back all transactions for a connection when disconnecting", async () => {
      const tx = await beginManagedTransaction({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
      });
      await expect(
        executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
          sql: "SELECT pg_sleep(0.05);",
          transactionId: tx.transactionId,
        }),
      ).resolves.toBeDefined();

      const cleaned = await rollbackTransactionsForConnection(PG_CONFIG.id, SESSION_A);
      expect(cleaned).toBeGreaterThanOrEqual(1);
      await expect(commitManagedTransaction(tx.transactionId, SESSION_A)).rejects.toThrow(
        /No active transaction/i,
      );

      // Keep the shared config registered for subsequent tests.
      registerConnectionConfig(PG_CONFIG, SESSION_A);
      expect(() => getConnectionConfig(PG_CONFIG.id, SESSION_B)).toThrow(/Unauthorized/i);
    });
  });

  describe("MySQL 8.4 and MariaDB 11 timeouts, cancellation, and transactions", () => {
    const engines = [
      { label: "MySQL 8.4", config: MYSQL_CONFIG, timeoutVar: "max_execution_time" },
      { label: "MariaDB 11", config: MARIADB_CONFIG, timeoutVar: "max_statement_time" },
    ] as const;

    for (const engineInfo of engines) {
      describe(engineInfo.label, () => {
        const { config, timeoutVar } = engineInfo;

        it("isolates and restores session timeout settings across pooled reuse", async () => {
          await withHeldMysqlConnections(config, async () => {
            const readSetting = () =>
              executeManagedQuery({
                config,
                sessionId: SESSION_A,
                database: "dg_main",
                sql: `SELECT @@SESSION.${timeoutVar} AS v;`,
              });
            const base = await readSetting();
            const baseValue = Number(base.rows[0].v);
            expect(baseValue).toBe(0);

            await expect(
              executeManagedQuery({
                config,
                sessionId: SESSION_A,
                database: "dg_main",
                sql: SLOW_MYSQL_SQL,
                timeoutMs: 500,
              }),
            ).rejects.toThrow();

            const after = await readSetting();
            expect(Number(after.rows[0].v)).toBe(baseValue);

            // Without restoration this SLEEP(0.7) would trip the leaked 500ms limit.
            const slowAllowed = await executeManagedQuery({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
              sql: "SELECT SLEEP(0.7) AS slept;",
            });
            expect(slowAllowed.rowCount).toBe(1);
          });
        });

        it("cancels real queries, handles cancel/timeout races, and reports cancellation failures truthfully", async () => {
          const cancelId = `p9-cancel-${config.engine}-${Date.now()}`;
          const slow = executeManagedQuery({
            config,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: SLOW_MYSQL_SQL,
            executionId: cancelId,
          });
          const slowRejected = expect(slow).rejects.toThrow(/Query cancelled by user/);
          let slowSettled = false;
          try {
            await waitForActiveQuery(cancelId);
            await delay(100);
            await expect(cancelActiveQuery(cancelId, SESSION_B)).rejects.toThrow(
              /Unauthorized/i,
            );
            const cancelResult = await cancelActiveQuery(cancelId, SESSION_A);
            expect(cancelResult.ok).toBe(true);
            expect(cancelResult.message).toMatch(/Cancelled/);
            await slowRejected;
            slowSettled = true;
          } finally {
            if (!slowSettled) {
              await cancelActiveQuery(cancelId, SESSION_A).catch(() => {});
              await slowRejected.catch(() => {});
            }
          }

          const unknown = await cancelActiveQuery(`p9-missing-${Date.now()}`, SESSION_A);
          expect(unknown.ok).toBe(false);
          expect(unknown.message).toMatch(/already completed or not found/i);

          const raceId = `p9-race-${config.engine}-${Date.now()}`;
          const running = executeManagedQuery({
            config,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: SLOW_MYSQL_SQL,
            executionId: raceId,
            timeoutMs: 500,
          });
          running.catch(() => {});
          await waitForActiveQuery(raceId);
          const canceling = delay(420).then(() => cancelActiveQuery(raceId, SESSION_A));
          const [settled, cancelSettled] = await Promise.allSettled([running, canceling]);
          expect(settled.status).toBe("rejected");
          expect(cancelSettled.status).toBe("fulfilled");
          if (cancelSettled.status === "fulfilled" && !cancelSettled.value.ok) {
            expect(cancelSettled.value.message).toMatch(
              /already completed|already in progress|Backend process ID/i,
            );
          }

          const activeQueries = getActiveQueryMap();
          const fakeId = `p9-reject-${config.engine}-${Date.now()}`;
          activeQueries.set(fakeId, {
            executionId: fakeId,
            sessionId: SESSION_A,
            connectionId: config.id,
            database: "dg_main",
            engine: config.engine as "mysql" | "mariadb",
            mysqlThreadId: 999_999_999,
            cancelled: false,
            cancelRequested: false,
            config,
          });
          try {
            const rejected = await cancelActiveQuery(fakeId, SESSION_A);
            expect(rejected.ok).toBe(false);
            expect(rejected.message).toMatch(/Failed to cancel query/i);
          } finally {
            activeQueries.delete(fakeId);
          }

          const alive = await executeManagedQuery({
            config,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: "SELECT 1 AS alive;",
          });
          expect(Number(alive.rows[0].alive)).toBe(1);
        });

        it("supports ownership-safe rollback/commit, timeout isolation in transactions, and connection loss cleanup", async () => {
          const table = `p9_tx_${config.engine}`;
          await executeManagedQuery({
            config,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: `DROP TABLE IF EXISTS ${table};`,
          });
          await executeManagedQuery({
            config,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: `CREATE TABLE ${table} (id INT PRIMARY KEY, val VARCHAR(32));`,
          });

          const txIds: string[] = [];
          try {
            const tx1 = await beginManagedTransaction({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
            });
            txIds.push(tx1.transactionId);
            await expect(
              executeManagedQuery({
                config,
                sessionId: SESSION_A,
                database: "dg_main",
                sql: `INSERT INTO ${table} (id, val) VALUES (1, 'rolled-back');`,
                transactionId: tx1.transactionId,
              }),
            ).resolves.toBeDefined();
            await expect(
              executeManagedQuery({
                config,
                sessionId: SESSION_B,
                database: "dg_main",
                sql: "SELECT 1;",
                transactionId: tx1.transactionId,
              }),
            ).rejects.toThrow(/unauthorized/i);
            await expect(
              commitManagedTransaction(tx1.transactionId, SESSION_B),
            ).rejects.toThrow(/Unauthorized/i);

            await expect(
              executeManagedQuery({
                config,
                sessionId: SESSION_A,
                database: "dg_main",
                sql: SLOW_MYSQL_SQL,
                transactionId: tx1.transactionId,
                timeoutMs: 500,
              }),
            ).rejects.toThrow();

            const setting = await executeManagedQuery({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
              sql: `SELECT @@SESSION.${timeoutVar} AS v;`,
              transactionId: tx1.transactionId,
            });
            expect(Number(setting.rows[0].v)).toBe(0);

            const inside = await executeManagedQuery({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
              sql: `SELECT COUNT(*) AS n FROM ${table};`,
              transactionId: tx1.transactionId,
            });
            expect(Number(inside.rows[0].n)).toBe(1);

            await rollbackManagedTransaction(tx1.transactionId, SESSION_A);
            const afterRollback = await executeManagedQuery({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
              sql: `SELECT COUNT(*) AS n FROM ${table};`,
            });
            expect(Number(afterRollback.rows[0].n)).toBe(0);

            const tx2 = await beginManagedTransaction({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
            });
            txIds.push(tx2.transactionId);
            await executeManagedQuery({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
              sql: `INSERT INTO ${table} (id, val) VALUES (2, 'committed');`,
              transactionId: tx2.transactionId,
            });
            await commitManagedTransaction(tx2.transactionId, SESSION_A);
            const afterCommit = await executeManagedQuery({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
              sql: `SELECT val FROM ${table} WHERE id = 2;`,
            });
            expect(afterCommit.rows[0].val).toBe("committed");

            const tx3 = await beginManagedTransaction({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
            });
            txIds.push(tx3.transactionId);
            await expect(
              executeManagedQuery({
                config,
                sessionId: SESSION_A,
                database: "dg_main",
                sql: `INSERT INTO ${table} (id, val) VALUES (3, 'lost');`,
                transactionId: tx3.transactionId,
              }),
            ).resolves.toBeDefined();
            await expect(
              executeManagedQuery({
                config,
                sessionId: SESSION_A,
                database: "dg_main",
                sql: "KILL CONNECTION_ID();",
                transactionId: tx3.transactionId,
              }),
            ).rejects.toThrow();
            await expect(
              commitManagedTransaction(tx3.transactionId, SESSION_A),
            ).rejects.toThrow(/No active transaction/i);
            const alive = await executeManagedQuery({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
              sql: "SELECT 1 AS alive;",
            });
            expect(Number(alive.rows[0].alive)).toBe(1);
          } finally {
            await Promise.allSettled(
              txIds.map((id) =>
                rollbackManagedTransaction(id, SESSION_A).catch(() => {}),
              ),
            );
            await executeManagedQuery({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
              sql: `DROP TABLE IF EXISTS ${table};`,
            }).catch(() => {});
          }
        });
      });
    }

    describe("Server-side query pagination", () => {
      const sequenceSql =
        "WITH RECURSIVE seq AS (SELECT 1 AS n UNION ALL SELECT n + 1 FROM seq WHERE n < 10) SELECT n FROM seq ORDER BY n;";

      const engines = [
        { label: "PostgreSQL", config: PG_CONFIG },
        { label: "MySQL", config: MYSQL_CONFIG },
        { label: "MariaDB", config: MARIADB_CONFIG },
      ] as const;

      for (const { label, config } of engines) {
        it(`${label} returns ordered pages, metadata, and enforces configured limits`, async () => {
          const first = await executeManagedQuery({
            config,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: sequenceSql,
            limit: 3,
            offset: 0,
          });
          expect(first.rows.map((row) => Number(row.n))).toEqual([1, 2, 3]);
          expect(first).toMatchObject({
            rowCount: 3,
            limit: 3,
            offset: 0,
            hasMore: true,
            truncated: true,
            paginated: true,
          });

          const last = await executeManagedQuery({
            config,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: sequenceSql,
            limit: 3,
            offset: 9,
          });
          expect(last.rows.map((row) => Number(row.n))).toEqual([10]);
          expect(last).toMatchObject({
            rowCount: 1,
            limit: 3,
            offset: 9,
            hasMore: false,
            truncated: false,
            paginated: true,
          });

          const beyond = await executeManagedQuery({
            config,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: sequenceSql,
            limit: 3,
            offset: 50,
          });
          expect(beyond.rows).toEqual([]);
          expect(beyond.hasMore).toBe(false);

          vi.stubEnv("DATAGRIP_QUERY_RESULT_LIMIT", "2");
          vi.stubEnv("DATAGRIP_QUERY_RESULT_LIMIT_MAX", "4");
          try {
            const defaulted = await executeManagedQuery({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
              sql: sequenceSql,
            });
            expect(defaulted.rows.map((row) => Number(row.n))).toEqual([1, 2]);
            expect(defaulted).toMatchObject({ limit: 2, offset: 0, hasMore: true });

            const clamped = await executeManagedQuery({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
              sql: sequenceSql,
              limit: 99,
            });
            expect(clamped.rows.map((row) => Number(row.n))).toEqual([1, 2, 3, 4]);
            expect(clamped).toMatchObject({ limit: 4, offset: 0, hasMore: true });
          } finally {
            vi.unstubAllEnvs();
          }
        });

        it(`${label} paginates inside a pinned transaction`, async () => {
          const tx = await beginManagedTransaction({
            config,
            sessionId: SESSION_A,
            database: "dg_main",
          });
          try {
            const page = await executeManagedQuery({
              config,
              sessionId: SESSION_A,
              database: "dg_main",
              sql: sequenceSql,
              transactionId: tx.transactionId,
              limit: 2,
              offset: 2,
            });
            expect(page.rows.map((row) => Number(row.n))).toEqual([3, 4]);
            expect(page).toMatchObject({
              rowCount: 2,
              limit: 2,
              offset: 2,
              hasMore: true,
              truncated: true,
              paginated: true,
            });
          } finally {
            await rollbackManagedTransaction(tx.transactionId, SESSION_A).catch(() => {});
          }
        });
      }
    });

    describe("Concurrent database sessions", () => {
      it("runs concurrent queries and cancellation without cross-session leakage", async () => {
        const configB: ServerConnectionConfig = {
          ...PG_CONFIG,
          id: "p9-pg-18-session-b",
          name: "Hardening PG 18 Session B",
        };
        registerConnectionConfig(configB, SESSION_B);
        const txA = await beginManagedTransaction({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
        });
        try {
          const concurrent = await Promise.all(
            Array.from({ length: 8 }, (_, index) => {
              const useSessionB = index % 2 === 1;
              return executeManagedQuery({
                config: useSessionB ? configB : PG_CONFIG,
                sessionId: useSessionB ? SESSION_B : SESSION_A,
                database: "dg_main",
                sql: `SELECT ${index} AS marker, '${useSessionB ? "B" : "A"}' AS session_label, pg_sleep(0.02) AS slept;`,
              });
            }),
          );
          concurrent.forEach((result, index) => {
            expect(Number(result.rows[0].marker)).toBe(index);
            expect(result.rows[0].session_label).toBe(index % 2 === 1 ? "B" : "A");
          });

          await executeManagedQuery({
            config: PG_CONFIG,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: "CREATE TABLE public.p9_concurrent (id int PRIMARY KEY);",
            transactionId: txA.transactionId,
          });
          await executeManagedQuery({
            config: PG_CONFIG,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: "INSERT INTO public.p9_concurrent (id) VALUES (1);",
            transactionId: txA.transactionId,
          });
          const unseenFromB = await executeManagedQuery({
            config: configB,
            sessionId: SESSION_B,
            database: "dg_main",
            sql: "SELECT to_regclass('public.p9_concurrent') AS table_name;",
          });
          expect(unseenFromB.rows[0].table_name).toBeNull();
          await expect(
            executeManagedQuery({
              config: PG_CONFIG,
              sessionId: SESSION_B,
              database: "dg_main",
              sql: "SELECT 1;",
              transactionId: txA.transactionId,
            }),
          ).rejects.toThrow(/unauthorized/i);

          const cancelId = `p9-concurrent-cancel-${Date.now()}`;
          const slowA = executeManagedQuery({
            config: PG_CONFIG,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: "SELECT pg_sleep(2);",
            executionId: cancelId,
          });
          const slowARejected = expect(slowA).rejects.toThrow(/Query cancelled by user/);
          let slowASettled = false;
          const otherSessionQuery = executeManagedQuery({
            config: configB,
            sessionId: SESSION_B,
            database: "dg_main",
            sql: "SELECT pg_sleep(0.2) AS slept, 'B' AS label;",
          });
          otherSessionQuery.catch(() => {});
          try {
            await waitForActiveQuery(cancelId);
            await delay(50);
            const cancelResult = await cancelActiveQuery(cancelId, SESSION_A);
            expect(cancelResult.ok).toBe(true);
            await slowARejected;
            slowASettled = true;
            const otherResult = await otherSessionQuery;
            expect(otherResult.rows[0].label).toBe("B");
          } finally {
            if (!slowASettled) {
              await cancelActiveQuery(cancelId, SESSION_A).catch(() => {});
              await slowARejected.catch(() => {});
            }
            await otherSessionQuery.catch(() => {});
          }
        } finally {
          await rollbackManagedTransaction(txA.transactionId, SESSION_A).catch(() => {});
          await executeManagedQuery({
            config: PG_CONFIG,
            sessionId: SESSION_A,
            database: "dg_main",
            sql: "DROP TABLE IF EXISTS public.p9_concurrent;",
          }).catch(() => {});
          await removeConnectionConfig(configB.id, SESSION_B).catch(() => {});
        }
      });
    });
  });
});
