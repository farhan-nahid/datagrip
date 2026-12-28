import { afterEach, describe, expect, it } from "bun:test";
import type { ServerConnectionConfig } from "@datagrip/contracts";
import {
  beginManagedTransaction,
  cancelActiveQuery,
  cleanupAllManagedState,
  closeAllPools,
  commitManagedTransaction,
  executeManagedQuery,
  getAdapterForConfig,
  getConnectionConfig,
  getMysqlPool,
  getPgPool,
  getPoolConfigDefaults,
  getPoolStats,
  MysqlAdapter,
  PostgresAdapter,
  quoteMysqlIdent,
  quotePgIdent,
  registerConnectionConfig,
  removeConnectionConfig,
  rollbackManagedTransaction,
} from "../src/database";

const pgConfig: ServerConnectionConfig = {
  id: "test-pg-1",
  name: "Test PG",
  engine: "postgresql",
  host: "127.0.0.1",
  port: 5432,
  database: "dg_main",
  username: "dg_test",
  password: "secret",
  sslMode: "disable",
};

const mysqlConfig: ServerConnectionConfig = {
  id: "test-mysql-1",
  name: "Test MySQL",
  engine: "mysql",
  host: "127.0.0.1",
  port: 3306,
  database: "dg_main",
  username: "dg_test",
  password: "secret",
  sslMode: "disable",
};

const mariadbConfig: ServerConnectionConfig = {
  ...mysqlConfig,
  id: "test-maria-1",
  name: "Test MariaDB",
  engine: "mariadb",
};

function getGlobalDbStore() {
  const g = globalThis as unknown as {
    __datagripApiDbStore?: {
      pgPools: Map<string, unknown>;
      mysqlPools: Map<string, unknown>;
    };
  };
  return g.__datagripApiDbStore!;
}

afterEach(async () => {
  await cleanupAllManagedState();
  await closeAllPools();
});

describe("Connection Manager", () => {
  it("enforces session ownership on getConnectionConfig and removeConnectionConfig", async () => {
    registerConnectionConfig(pgConfig, "session-a");
    expect(getConnectionConfig("test-pg-1", "session-a")?.id).toBe("test-pg-1");
    expect(() => getConnectionConfig("test-pg-1", "session-b")).toThrow(/Unauthorized/i);
    await expect(removeConnectionConfig("test-pg-1", "session-b")).rejects.toThrow(
      /Unauthorized/i,
    );
    await removeConnectionConfig("test-pg-1", "session-a");
    expect(getConnectionConfig("test-pg-1", "session-a")).toBeUndefined();
  });

  it("selects PostgresAdapter/MysqlAdapter and rejects unimplemented engines", () => {
    expect(getAdapterForConfig(pgConfig)).toBeInstanceOf(PostgresAdapter);
    expect(getAdapterForConfig(mysqlConfig)).toBeInstanceOf(MysqlAdapter);
    expect(getAdapterForConfig(mariadbConfig)).toBeInstanceOf(MysqlAdapter);
    expect(() =>
      getAdapterForConfig({ ...pgConfig, engine: "sqlite" }),
    ).toThrow(/not configured yet/i);
  });

  it("computes bounded pool config defaults", () => {
    const defaults = getPoolConfigDefaults();
    expect(defaults.maxConnections).toBeGreaterThanOrEqual(1);
    expect(defaults.maxConnections).toBeLessThanOrEqual(10);
    expect(defaults.connectionTimeoutMillis).toBe(8000);
  });
});

describe("PostgreSQL Adapter", () => {
  it("quotes PostgreSQL identifiers safely", () => {
    expect(quotePgIdent("users")).toBe('"users"');
    expect(quotePgIdent('bad"ident')).toBe('"bad""ident"');
  });

  it("prevents dropping the active maintenance database", async () => {
    const adapter = new PostgresAdapter(pgConfig);
    await expect(
      adapter.dropObject({
        kind: "database",
        database: "dg_main",
        name: "dg_main",
      }),
    ).rejects.toThrow(/Cannot drop the active initial\/maintenance database/i);
  });

  it("executes queries and restores search_path via pooled client", async () => {
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    let released = false;
    const mockClient = {
      query: async (sql: string, params?: unknown[]) => {
        queries.push({ sql, params });
        if (sql.includes("current_setting('search_path')")) {
          return { rows: [{ search_path: '"$user", public' }] };
        }
        return {
          fields: [{ name: "id", dataTypeID: 23 }],
          rows: [{ id: 42 }],
          rowCount: 1,
          command: "SELECT",
        };
      },
      release: () => {
        released = true;
      },
    };
    const mockPool = {
      connect: async () => mockClient,
      end: async () => {},
    };

    getGlobalDbStore().pgPools.set(`${pgConfig.id}::dg_main`, mockPool);
    const adapter = new PostgresAdapter(pgConfig);
    const res = await adapter.executeQuery("dg_main", "SELECT 42 AS id", "analytics");

    expect(res.rows).toEqual([{ id: 42 }]);
    expect(res.columns).toEqual([{ name: "id", dataType: "23" }]);
    expect(released).toBe(true);
    expect(queries.some((q) => q.sql.includes("set_config('search_path'"))).toBe(true);
  });
});

describe("MySQL Adapter", () => {
  it("quotes MySQL identifiers safely", () => {
    expect(quoteMysqlIdent("actor")).toBe("`actor`");
    expect(quoteMysqlIdent("bad`ident")).toBe("`bad``ident`");
  });

  it("executes SELECT and DML queries and returns normalized results", async () => {
    const mockPool = {
      query: async (sql: string) => {
        if (sql.startsWith("SELECT")) {
          return [[{ id: 1, name: "Alice" }], [{ name: "id" }, { name: "name" }]];
        }
        return [{ affectedRows: 2 }, undefined];
      },
      end: async () => {},
    };

    getGlobalDbStore().mysqlPools.set(`${mysqlConfig.id}::dg_main`, mockPool);
    const adapter = new MysqlAdapter(mysqlConfig);

    const selectRes = await adapter.executeQuery("dg_main", "SELECT id, name FROM users");
    expect(selectRes.rows).toEqual([{ id: 1, name: "Alice" }]);
    expect(selectRes.columns.map((c) => c.name)).toEqual(["id", "name"]);

    const dmlRes = await adapter.executeQuery("dg_main", "UPDATE users SET name = 'B'");
    expect(dmlRes.affectedRows).toBe(2);
    expect(dmlRes.rows[0]?.status).toContain("2 rows affected");
  });
});

describe("Transaction Lifecycle & Query Cancellation", () => {
  it("manages PostgreSQL transaction begin, pinned query, commit, and aborted-commit rollback", async () => {
    const executedSql: string[] = [];
    let commitReturnsRollback = false;
    const mockClient = {
      query: async (sql: string, params?: unknown[]) => {
        executedSql.push(sql);
        if (sql.includes("pg_backend_pid()")) {
          return {
            rows: [
              {
                pid: 999,
                statement_timeout: "0",
                search_path: '"$user", public',
              },
            ],
          };
        }
        if (sql === "COMMIT;" && commitReturnsRollback) {
          return { command: "ROLLBACK", rows: [] };
        }
        if (sql.startsWith("SELECT * FROM (")) {
          return {
            fields: [{ name: "val", dataTypeID: 23 }],
            rows: [{ val: 1 }],
            rowCount: 1,
            command: "SELECT",
          };
        }
        return { command: sql.replace(";", ""), rows: [], rowCount: 0, params };
      },
      release: () => {},
    };
    const mockPool = {
      connect: async () => mockClient,
      end: async () => {},
    };

    getGlobalDbStore().pgPools.set(`${pgConfig.id}::dg_main`, mockPool);

    // Normal begin -> query -> commit
    const { transactionId } = await beginManagedTransaction({
      config: pgConfig,
      sessionId: "sess-1",
      database: "dg_main",
    });

    await expect(
      executeManagedQuery({
        config: pgConfig,
        sessionId: "sess-2",
        database: "dg_main",
        sql: "SELECT 1",
        transactionId,
      }),
    ).rejects.toThrow(/Unauthorized/i);

    const txRes = await executeManagedQuery({
      config: pgConfig,
      sessionId: "sess-1",
      database: "dg_main",
      sql: "SELECT 1 AS val",
      transactionId,
    });
    expect(txRes.rows).toEqual([{ val: 1 }]);

    await commitManagedTransaction(transactionId, "sess-1");
    expect(executedSql).toContain("BEGIN;");
    expect(executedSql).toContain("COMMIT;");

    // Aborted transaction commit detection
    commitReturnsRollback = true;
    const tx2 = await beginManagedTransaction({
      config: pgConfig,
      sessionId: "sess-1",
      database: "dg_main",
    });
    await expect(commitManagedTransaction(tx2.transactionId, "sess-1")).rejects.toThrow(
      /rolled back instead of committed/i,
    );
  });

  it("cancels active PostgreSQL and MySQL/MariaDB queries with session ownership checks", async () => {
    let releasePgQuery!: () => void;
    const pgQueryGate = new Promise<void>((resolve) => {
      releasePgQuery = resolve;
    });
    const pgCancelCalls: number[] = [];

    const mockPgClient = {
      query: async (sql: string) => {
        if (sql.includes("pg_backend_pid()")) {
          return {
            rows: [
              {
                pid: 4321,
                statement_timeout: "0",
                search_path: '"$user", public',
              },
            ],
          };
        }
        await pgQueryGate;
        const err = new Error("canceling statement due to user request") as Error & {
          code: string;
        };
        err.code = "57014";
        throw err;
      },
      release: () => {},
    };
    const mockPgPool = {
      connect: async () => mockPgClient,
      query: async (_sql: string, params?: unknown[]) => {
        pgCancelCalls.push(Number(params?.[0]));
        return { rows: [{ cancelled: true }] };
      },
      end: async () => {},
    };

    getGlobalDbStore().pgPools.set(`${pgConfig.id}::dg_main`, mockPgPool);

    const pendingPg = executeManagedQuery({
      config: pgConfig,
      sessionId: "sess-pg",
      database: "dg_main",
      sql: "SELECT pg_sleep(10)",
      executionId: "exec-pg-cancel",
    });

    // Wait a microtask for active query registration
    await new Promise((r) => setTimeout(r, 15));

    await expect(cancelActiveQuery("exec-pg-cancel", "wrong-session")).rejects.toThrow(
      /Unauthorized/i,
    );

    const cancelRes = await cancelActiveQuery("exec-pg-cancel", "sess-pg");
    expect(cancelRes.ok).toBe(true);
    expect(pgCancelCalls).toEqual([4321]);

    releasePgQuery();
    await expect(pendingPg).rejects.toThrow(/Query cancelled by user/i);

    const missing = await cancelActiveQuery("non-existent-exec", "sess-pg");
    expect(missing.ok).toBe(false);

    // MySQL KILL QUERY check
    let releaseMysqlQuery!: () => void;
    const mysqlQueryGate = new Promise<void>((resolve) => {
      releaseMysqlQuery = resolve;
    });
    const mysqlKillCalls: number[] = [];

    const mockMysqlConn = {
      threadId: 7788,
      query: async (sql: string) => {
        if (sql.startsWith("SELECT @@SESSION.")) {
          return [[{ v: 0 }], undefined];
        }
        await mysqlQueryGate;
        const err = new Error("Query execution was interrupted") as Error & {
          code: string;
          errno: number;
        };
        err.code = "ER_QUERY_INTERRUPTED";
        err.errno = 1317;
        throw err;
      },
      release: () => {},
      destroy: () => {},
    };
    const mockMysqlPool = {
      getConnection: async () => mockMysqlConn,
      query: async (_sql: string, params?: unknown[]) => {
        mysqlKillCalls.push(Number(params?.[0]));
        return [{ affectedRows: 0 }, undefined];
      },
      end: async () => {},
    };

    getGlobalDbStore().mysqlPools.set(`${mariadbConfig.id}::dg_main`, mockMysqlPool);

    const pendingMaria = executeManagedQuery({
      config: mariadbConfig,
      sessionId: "sess-maria",
      database: "dg_main",
      sql: "SELECT SLEEP(10)",
      executionId: "exec-maria-cancel",
    });

    await new Promise((r) => setTimeout(r, 15));
    const mariaCancel = await cancelActiveQuery("exec-maria-cancel", "sess-maria");
    expect(mariaCancel.ok).toBe(true);
    expect(mariaCancel.message).toContain("MariaDB");
    expect(mysqlKillCalls).toEqual([7788]);

    releaseMysqlQuery();
    await expect(pendingMaria).rejects.toThrow(/Query cancelled by user/i);

    // Cleanup verification
    await rollbackManagedTransaction("missing-tx", "sess-1").catch(() => {});
    expect(getPoolStats().pgPools).toBeGreaterThanOrEqual(0);
  });
});

describe("Database Resource Limits & Deterministic Pool Lifecycle", () => {
  const prevMaxPools = process.env.DATAGRIP_MAX_POOLS_PER_PROCESS;
  const prevMaxConns = process.env.DATAGRIP_MAX_CONNECTIONS_PER_SESSION;

  afterEach(() => {
    if (prevMaxPools === undefined) {
      delete process.env.DATAGRIP_MAX_POOLS_PER_PROCESS;
    } else {
      process.env.DATAGRIP_MAX_POOLS_PER_PROCESS = prevMaxPools;
    }
    if (prevMaxConns === undefined) {
      delete process.env.DATAGRIP_MAX_CONNECTIONS_PER_SESSION;
    } else {
      process.env.DATAGRIP_MAX_CONNECTIONS_PER_SESSION = prevMaxConns;
    }
  });

  it("enforces per-session registered connection limits and allows updating existing connections", () => {
    process.env.DATAGRIP_MAX_CONNECTIONS_PER_SESSION = "2";
    const beforeRejections = getPoolStats().connectionLimitRejections;

    registerConnectionConfig({ ...pgConfig, id: "lim-1" }, "sess-lim-a");
    registerConnectionConfig({ ...pgConfig, id: "lim-2" }, "sess-lim-a");
    // Updating an existing connection ID for the same session must succeed
    registerConnectionConfig({ ...pgConfig, id: "lim-2", name: "Updated" }, "sess-lim-a");

    // 3rd distinct connection for same session must fail with 429 HTTPException
    let caught: unknown;
    try {
      registerConnectionConfig({ ...pgConfig, id: "lim-3" }, "sess-lim-a");
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as { status?: number }).status).toBe(429);
    expect((caught as Error).message).toMatch(/Maximum registered database connections/i);
    expect(getPoolStats().connectionLimitRejections).toBe(beforeRejections + 1);

    // Another session still has its own quota
    expect(() =>
      registerConnectionConfig({ ...pgConfig, id: "lim-b-1" }, "sess-lim-b"),
    ).not.toThrow();
  });

  it("enforces per-process pool limits across PostgreSQL, MySQL, and MariaDB and reuses existing pools", async () => {
    process.env.DATAGRIP_MAX_POOLS_PER_PROCESS = "2";
    const beforePoolRejections = getPoolStats().poolLimitRejections;

    const p1 = getPgPool({ ...pgConfig, id: "pool-pg-1" }, "db1");
    const p1Again = getPgPool({ ...pgConfig, id: "pool-pg-1" }, "db1");
    expect(p1Again).toBe(p1);

    const m1 = getMysqlPool({ ...mariadbConfig, id: "pool-maria-1" }, "db1");
    expect(m1).toBeDefined();
    expect(getPoolStats().totalPools).toBe(2);

    // 3rd pool exceeds limit
    let caught: unknown;
    try {
      getPgPool({ ...pgConfig, id: "pool-pg-2" }, "db2");
    } catch (err) {
      caught = err;
    }
    expect((caught as { status?: number }).status).toBe(503);
    expect((caught as Error).message).toMatch(/Maximum database pool limit/i);
    expect(getPoolStats().poolLimitRejections).toBe(beforePoolRejections + 1);

    // Closing one connection frees capacity for a new pool
    await removeConnectionConfig("pool-pg-1", "unused-session");
    expect(getPoolStats().totalPools).toBe(1);
    expect(() => getPgPool({ ...pgConfig, id: "pool-pg-2" }, "db2")).not.toThrow();
    expect(getPoolStats().totalPools).toBe(2);
  });

  it("leaves no stale registry entries if pool creation fails", () => {
    const badConfig = {
      ...pgConfig,
      id: "bad-host-pool",
      host: "169.254.169.254", // blocked metadata IP
    };
    expect(() => getPgPool(badConfig, "db1")).toThrow(/blocked/i);
    expect(getGlobalDbStore().pgPools.has("bad-host-pool::db1")).toBe(false);
    expect(getPoolStats().totalPools).toBe(0);
  });

  it("detaches and closes pools deterministically even if pool.end() rejects", async () => {
    let endCalls = 0;
    getGlobalDbStore().pgPools.set("det-1::db1", {
      end: async () => {
        endCalls += 1;
        throw new Error("socket already closed");
      },
    });
    getGlobalDbStore().mysqlPools.set("det-2::db1", {
      end: async () => {
        endCalls += 1;
      },
    });

    await closeAllPools();
    expect(endCalls).toBe(2);
    expect(getPoolStats().totalPools).toBe(0);
  });
});
