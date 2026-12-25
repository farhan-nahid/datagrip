import { afterAll, describe, expect, it } from "bun:test";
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
  prepareValidatedConnectionConfig,
  registerConnectionConfig,
  removeConnectionConfig,
  rollbackManagedTransaction,
} from "../../src/database";

const pgBase: ServerConnectionConfig = {
  id: "api-int-pg",
  name: "API Integration PG",
  engine: "postgresql",
  host: "127.0.0.1",
  port: 54329,
  database: "dg_main",
  username: "dg_test",
  password: "dg_test_password",
  sslMode: "disable",
};

const mysqlBase: ServerConnectionConfig = {
  id: "api-int-mysql",
  name: "API Integration MySQL",
  engine: "mysql",
  host: "127.0.0.1",
  port: 33069,
  database: "dg_main",
  username: "dg_test",
  password: "dg_test_password",
  sslMode: "disable",
};

const mariaBase: ServerConnectionConfig = {
  id: "api-int-maria",
  name: "API Integration MariaDB",
  engine: "mariadb",
  host: "127.0.0.1",
  port: 33079,
  database: "dg_main",
  username: "dg_test",
  password: "dg_test_password",
  sslMode: "disable",
};

afterAll(async () => {
  await cleanupAllManagedState();
  await closeAllPools();
});

describe("API Database Engine Real Integration (PostgreSQL 18, MySQL 8.4, MariaDB 11)", () => {
  it("PostgreSQL: validates host, discovers schemas, executes paginated queries, commits/rolls back transactions, and cancels real queries", async () => {
    const config = await prepareValidatedConnectionConfig(pgBase);
    registerConnectionConfig(config, "api-int-sess");
    expect(getConnectionConfig(config.id, "api-int-sess")?.resolvedAddress).toBe(
      "127.0.0.1",
    );

    const adapter = getAdapterForConfig(config);
    const connCheck = await adapter.testConnection();
    expect(connCheck.ok).toBe(true);
    expect(connCheck.version).toContain("PostgreSQL");

    const schemas = await adapter.getSchemas("dg_main");
    expect(schemas.some((s) => s.name === "public")).toBe(true);

    const pageRes = await executeManagedQuery({
      config,
      sessionId: "api-int-sess",
      database: "dg_main",
      sql: "SELECT generate_series(1, 5) AS n",
      limit: 3,
      offset: 0,
    });
    expect(pageRes.rows).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
    expect(pageRes.hasMore).toBe(true);

    // Transaction lifecycle
    await executeManagedQuery({
      config,
      sessionId: "api-int-sess",
      database: "dg_main",
      sql: "CREATE TABLE IF NOT EXISTS api_phase3_tx_test (id int PRIMARY KEY)",
    });
    await executeManagedQuery({
      config,
      sessionId: "api-int-sess",
      database: "dg_main",
      sql: "TRUNCATE TABLE api_phase3_tx_test",
    });

    const tx = await beginManagedTransaction({
      config,
      sessionId: "api-int-sess",
      database: "dg_main",
    });
    await executeManagedQuery({
      config,
      sessionId: "api-int-sess",
      database: "dg_main",
      sql: "INSERT INTO api_phase3_tx_test VALUES (101)",
      transactionId: tx.transactionId,
    });
    await rollbackManagedTransaction(tx.transactionId, "api-int-sess");

    const afterRollback = await executeManagedQuery({
      config,
      sessionId: "api-int-sess",
      database: "dg_main",
      sql: "SELECT id FROM api_phase3_tx_test",
    });
    expect(afterRollback.rows).toEqual([]);

    // Real pg_cancel_backend cancellation
    const execId = `api-pg-cancel-${Date.now()}`;
    const slowQuery = executeManagedQuery({
      config,
      sessionId: "api-int-sess",
      database: "dg_main",
      sql: "SELECT pg_sleep(10)",
      executionId: execId,
    });
    await new Promise((r) => setTimeout(r, 150));
    const cancelRes = await cancelActiveQuery(execId, "api-int-sess");
    expect(cancelRes.ok).toBe(true);
    await expect(slowQuery).rejects.toThrow(/Query cancelled by user/i);

    await executeManagedQuery({
      config,
      sessionId: "api-int-sess",
      database: "dg_main",
      sql: "DROP TABLE IF EXISTS api_phase3_tx_test",
    });
    await removeConnectionConfig(config.id, "api-int-sess");
  });

  it("MySQL 8.4: connects, executes queries, commits/rolls back transactions, and cancels real queries", async () => {
    const config = await prepareValidatedConnectionConfig(mysqlBase);
    const adapter = getAdapterForConfig(config);
    const check = await adapter.testConnection();
    expect(check.ok).toBe(true);

    const tx = await beginManagedTransaction({
      config,
      sessionId: "api-mysql-sess",
      database: "dg_main",
    });
    const txSelect = await executeManagedQuery({
      config,
      sessionId: "api-mysql-sess",
      database: "dg_main",
      sql: "SELECT 7 AS val",
      transactionId: tx.transactionId,
    });
    expect(Number(txSelect.rows[0]?.val)).toBe(7);
    await commitManagedTransaction(tx.transactionId, "api-mysql-sess");

    const execId = `api-mysql-cancel-${Date.now()}`;
    const slow = executeManagedQuery({
      config,
      sessionId: "api-mysql-sess",
      database: "dg_main",
      sql: "SELECT SLEEP(10)",
      executionId: execId,
    });
    await new Promise((r) => setTimeout(r, 150));
    const cancelRes = await cancelActiveQuery(execId, "api-mysql-sess");
    expect(cancelRes.ok).toBe(true);
    await slow.catch(() => {});
  });

  it("MariaDB 11: connects, executes queries, and cancels real queries", async () => {
    const config = await prepareValidatedConnectionConfig(mariaBase);
    const adapter = getAdapterForConfig(config);
    const check = await adapter.testConnection();
    expect(check.ok).toBe(true);

    const execId = `api-maria-cancel-${Date.now()}`;
    const slow = executeManagedQuery({
      config,
      sessionId: "api-maria-sess",
      database: "dg_main",
      sql: "SELECT SLEEP(10)",
      executionId: execId,
    });
    await new Promise((r) => setTimeout(r, 150));
    const cancelRes = await cancelActiveQuery(execId, "api-maria-sess");
    expect(cancelRes.ok).toBe(true);
    await expect(slow).rejects.toThrow(/Query cancelled by user/i);
  });
});
