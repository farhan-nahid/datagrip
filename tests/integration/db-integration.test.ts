import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ServerConnectionConfig } from "@/lib/database/adapters/database-adapter";
import { MysqlAdapter } from "@/lib/database/adapters/mysql-adapter";
import { PostgresAdapter } from "@/lib/database/adapters/postgres-adapter";
import { sanitizeDbError } from "@/lib/database/api-security";
import {
  closePoolsForConnection,
  getConnectionConfig,
  registerConnectionConfig,
  removeConnectionConfig,
} from "@/lib/database/connection-manager";
import {
  beginManagedTransaction,
  cancelActiveQuery,
  commitManagedTransaction,
  executeManagedQuery,
  rollbackManagedTransaction,
} from "@/lib/database/execution-manager";
import { parseExplainRows } from "@/lib/database/explain-parser";
import { validateHostPolicy } from "@/lib/database/host-policy";

const PG_CONFIG: ServerConnectionConfig = {
  id: "int-pg-18",
  name: "Test PG 18",
  engine: "postgresql",
  host: "127.0.0.1",
  port: 54329,
  database: "dg_main",
  username: "dg_test",
  password: "dg_test_password",
  sslMode: "disable",
};

const MYSQL_CONFIG: ServerConnectionConfig = {
  id: "int-mysql-8",
  name: "Test MySQL 8",
  engine: "mysql",
  host: "127.0.0.1",
  port: 33069,
  database: "dg_main",
  username: "root",
  password: "dg_root_password",
  sslMode: "disable",
};

const MARIADB_CONFIG: ServerConnectionConfig = {
  id: "int-mariadb-11",
  name: "Test MariaDB 11",
  engine: "mariadb",
  host: "127.0.0.1",
  port: 33079,
  database: "dg_main",
  username: "root",
  password: "dg_root_password",
  sslMode: "disable",
};

const SESSION_A = "session-alpha-1234567890";
const SESSION_B = "session-bravo-1234567890";

describe("Phase 8 Real Database Integration Tests", () => {
  beforeAll(() => {
    registerConnectionConfig(PG_CONFIG, SESSION_A);
    registerConnectionConfig(MYSQL_CONFIG, SESSION_A);
    registerConnectionConfig(MARIADB_CONFIG, SESSION_A);
  });

  afterAll(async () => {
    await removeConnectionConfig(PG_CONFIG.id, SESSION_A);
    await removeConnectionConfig(MYSQL_CONFIG.id, SESSION_A);
    await removeConnectionConfig(MARIADB_CONFIG.id, SESSION_A);
  });

  describe("PostgreSQL 18 Integration", () => {
    const pg = new PostgresAdapter(PG_CONFIG);

    it("connects, discovers databases, schemas, tables, and columns", async () => {
      const testRes = await pg.testConnection();
      expect(testRes.ok).toBe(true);
      expect(testRes.version).toContain("PostgreSQL 18");

      const dbs = await pg.discoverDatabases(false);
      expect(dbs.some((d) => d.name === "dg_main")).toBe(true);

      const schemas = await pg.getSchemas("dg_main");
      expect(schemas.some((s) => s.name === "public")).toBe(true);
    });

    it("creates, renames, and drops a database safely", async () => {
      const tempDb = `dg_temp_${Date.now()}`;
      const renamedDb = `${tempDb}_ren`;
      await pg.createObject({ kind: "database", name: tempDb });
      let dbs = await pg.discoverDatabases(false);
      expect(dbs.some((d) => d.name === tempDb)).toBe(true);

      await pg.renameObject({
        kind: "database",
        database: tempDb,
        oldName: tempDb,
        newName: renamedDb,
      });
      dbs = await pg.discoverDatabases(false);
      expect(dbs.some((d) => d.name === renamedDb)).toBe(true);

      await pg.dropObject({ kind: "database", database: renamedDb, name: renamedDb });
      dbs = await pg.discoverDatabases(false);
      expect(dbs.some((d) => d.name === renamedDb)).toBe(false);
    });

    it("executes DDL, CRUD, TRUNCATE, EXPLAIN JSON, and EXPLAIN ANALYZE", async () => {
      await pg.executeQuery(
        "dg_main",
        `DROP TABLE IF EXISTS public.qa_items;
         CREATE TABLE public.qa_items (
           id serial PRIMARY KEY,
           name varchar(80) NOT NULL,
           meta jsonb,
           amount numeric(10,2),
           created_on date
         );`,
      );

      const objs = await pg.getSchemaObjects("dg_main", "public");
      expect(objs.tables.some((t) => t.name === "qa_items")).toBe(true);

      const cols = await pg.getColumns("dg_main", "public", "qa_items");
      expect(cols.find((c) => c.name === "id")?.isPrimaryKey).toBe(true);

      await pg.executeQuery(
        "dg_main",
        `INSERT INTO public.qa_items (name, meta, amount, created_on)
         VALUES ('alpha', '{"k":1}', 42.50, '2026-12-24'), ('beta', NULL, 10.00, '2026-12-24');`,
      );
      const sel = await pg.executeQuery(
        "dg_main",
        "SELECT * FROM public.qa_items ORDER BY id;",
      );
      expect(sel.rowCount).toBe(2);

      await pg.executeQuery(
        "dg_main",
        "UPDATE public.qa_items SET amount = 99.99 WHERE name = 'alpha';",
      );
      const upd = await pg.executeQuery(
        "dg_main",
        "SELECT amount FROM public.qa_items WHERE name = 'alpha';",
      );
      expect(Number(upd.rows[0].amount)).toBe(99.99);

      const expRes = await pg.executeQuery(
        "dg_main",
        "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT * FROM public.qa_items;",
      );
      const plan = parseExplainRows("postgresql", expRes.rows);
      expect(plan).not.toBeNull();
      expect(plan?.operation).toContain("Seq Scan");
      expect(plan?.actualRows).toBe(2);

      await pg.truncateTable("dg_main", "public", "qa_items");
      const afterTrunc = await pg.executeQuery(
        "dg_main",
        "SELECT * FROM public.qa_items;",
      );
      expect(afterTrunc.rowCount).toBe(0);

      await pg.dropObject({
        kind: "table",
        database: "dg_main",
        schema: "public",
        name: "qa_items",
      });
    });

    it("enforces query timeout and real pg_cancel_backend cancellation", async () => {
      await expect(
        executeManagedQuery({
          config: PG_CONFIG,
          sessionId: SESSION_A,
          database: "dg_main",
          sql: "SELECT pg_sleep(2);",
          timeoutMs: 500,
        }),
      ).rejects.toThrow();

      const execId = `cancel-pg-${Date.now()}`;
      const slowPromise = executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT pg_sleep(5);",
        executionId: execId,
      });
      const slowRejected = expect(slowPromise).rejects.toThrow();

      await new Promise((r) => setTimeout(r, 250));
      const cancelRes = await cancelActiveQuery(execId, SESSION_A);
      expect(cancelRes.ok).toBe(true);

      await slowRejected;

      // Subsequent query works normally (no leaked/broken connection)
      const okRes = await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT 1 AS alive;",
      });
      expect(okRes.rows[0].alive).toBe(1);
    });
  });

  describe("Transaction Reliability (PostgreSQL)", () => {
    it("isolates, rolls back, and commits on a pinned client", async () => {
      const pg = new PostgresAdapter(PG_CONFIG);
      await pg.executeQuery(
        "dg_main",
        "CREATE TABLE IF NOT EXISTS public.qa_tx (id int PRIMARY KEY, val text); TRUNCATE public.qa_tx;",
      );

      // 1. Begin & insert -> visible inside tx, rolled back -> gone
      const tx1 = await beginManagedTransaction({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        schema: "public",
      });
      await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "INSERT INTO public.qa_tx (id, val) VALUES (1, 'temp');",
        transactionId: tx1.transactionId,
      });
      const inside = await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT * FROM public.qa_tx;",
        transactionId: tx1.transactionId,
      });
      expect(inside.rowCount).toBe(1);

      await rollbackManagedTransaction(tx1.transactionId, SESSION_A);
      const afterRb = await pg.executeQuery("dg_main", "SELECT * FROM public.qa_tx;");
      expect(afterRb.rowCount).toBe(0);

      // 2. Begin & insert -> commit -> persists
      const tx2 = await beginManagedTransaction({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        schema: "public",
      });
      await executeManagedQuery({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "INSERT INTO public.qa_tx (id, val) VALUES (2, 'persisted');",
        transactionId: tx2.transactionId,
      });
      await commitManagedTransaction(tx2.transactionId, SESSION_A);
      const afterCommit = await pg.executeQuery("dg_main", "SELECT * FROM public.qa_tx;");
      expect(afterCommit.rowCount).toBe(1);
      expect(afterCommit.rows[0].val).toBe("persisted");

      await pg.dropObject({
        kind: "table",
        database: "dg_main",
        schema: "public",
        name: "qa_tx",
      });
    });
  });

  describe("MySQL 8.4 & MariaDB 11 Integration", () => {
    it("connects to MySQL 8.4, discovers databases, runs CRUD, EXPLAIN JSON, and cancellation", async () => {
      const mysql = new MysqlAdapter(MYSQL_CONFIG);
      const testRes = await mysql.testConnection();
      expect(testRes.ok).toBe(true);

      const dbs = await mysql.discoverDatabases();
      expect(dbs.some((d) => d.name === "dg_main")).toBe(true);

      await mysql.executeQuery(
        "dg_main",
        "CREATE TABLE IF NOT EXISTS qa_mysql (id INT AUTO_INCREMENT PRIMARY KEY, label VARCHAR(64));",
      );
      await mysql.executeQuery("dg_main", "INSERT INTO qa_mysql (label) VALUES ('m1');");
      const sel = await mysql.executeQuery("dg_main", "SELECT * FROM qa_mysql;");
      expect(sel.rowCount).toBeGreaterThanOrEqual(1);

      const exp = await mysql.executeQuery(
        "dg_main",
        "EXPLAIN FORMAT=JSON SELECT * FROM qa_mysql;",
      );
      const plan = parseExplainRows("mysql", exp.rows);
      expect(plan).not.toBeNull();

      const execId = `cancel-mysql-${Date.now()}`;
      const slow = executeManagedQuery({
        config: MYSQL_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
        sql: "SELECT SLEEP(5);",
        executionId: execId,
      });
      // SLEEP() may reject or return normally when interrupted; attach the
      // handler before awaiting cancel so the rejection is never unhandled.
      const slowSettled = slow.then(
        () => "resolved",
        () => "rejected",
      );
      await new Promise((r) => setTimeout(r, 250));
      const cancelRes = await cancelActiveQuery(execId, SESSION_A);
      expect(cancelRes.ok).toBe(true);
      await slowSettled;

      await mysql.dropObject({ kind: "table", database: "dg_main", name: "qa_mysql" });
      await closePoolsForConnection(MYSQL_CONFIG.id);
    });

    it("connects to MariaDB 11 and discovers databases", async () => {
      const maria = new MysqlAdapter(MARIADB_CONFIG);
      const testRes = await maria.testConnection();
      expect(testRes.ok).toBe(true);
      const dbs = await maria.discoverDatabases();
      expect(dbs.some((d) => d.name === "dg_main")).toBe(true);
    });
  });

  describe("Security & Session Isolation", () => {
    it("blocks Session B from accessing Session A connections and transactions", async () => {
      expect(() => getConnectionConfig(PG_CONFIG.id, SESSION_B)).toThrow(/Unauthorized/i);

      const tx = await beginManagedTransaction({
        config: PG_CONFIG,
        sessionId: SESSION_A,
        database: "dg_main",
      });
      await expect(commitManagedTransaction(tx.transactionId, SESSION_B)).rejects.toThrow(
        /Unauthorized/i,
      );
      await rollbackManagedTransaction(tx.transactionId, SESSION_A);
    });

    it("blocks SSRF cloud metadata endpoints and sanitizes error credentials", () => {
      expect(() => validateHostPolicy("169.254.169.254")).toThrow();
      expect(() => validateHostPolicy("metadata.google.internal")).toThrow();
      const clean = sanitizeDbError(
        new Error("postgresql://dg_test:dg_test_password@127.0.0.1:54329/dg_main"),
      );
      expect(clean).not.toContain("dg_test_password");
    });
  });

  describe("Performance & Large Result Set Benchmarks", () => {
    it("benchmarks connection, discovery, introspection, and 2,000-row query", async () => {
      const pg = new PostgresAdapter(PG_CONFIG);
      const t0 = performance.now();
      await pg.testConnection();
      const connMs = Math.round(performance.now() - t0);

      const t1 = performance.now();
      await pg.discoverDatabases(false);
      const discMs = Math.round(performance.now() - t1);

      const t2 = performance.now();
      await pg.getSchemaObjects("dg_main", "public");
      const introMs = Math.round(performance.now() - t2);

      const t3 = performance.now();
      const bigRes = await pg.executeQuery(
        "dg_main",
        "SELECT g AS id, md5(g::text) AS hash FROM generate_series(1, 2000) AS g;",
      );
      const queryMs = Math.round(performance.now() - t3);

      expect(bigRes.rowCount).toBe(2000);
      console.info(
        `[PERF] connect=${connMs}ms discover=${discMs}ms introspect=${introMs}ms 2000_rows=${queryMs}ms`,
      );
    });
  });
});
