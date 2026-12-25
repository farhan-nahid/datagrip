import {
  type APIRequestContext,
  expect,
  type PlaywrightWorkerArgs,
  test,
} from "@playwright/test";

const BASE_URL =
  process.env.E2E_BASE_URL || `http://127.0.0.1:${process.env.E2E_WEB_PORT || "3000"}`;
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:4000";

type Engine = "postgresql" | "mysql" | "mariadb";

interface EngineFixture {
  engine: Engine;
  port: number;
  database: string;
  schema: string;
  username: string;
  password: string;
  quote: (name: string) => string;
}

const ENGINES: EngineFixture[] = [
  {
    engine: "postgresql",
    port: 54329,
    database: "dg_main",
    schema: "public",
    username: "dg_test",
    password: "dg_test_password",
    quote: (name) => `"${name.replace(/"/g, '""')}"`,
  },
  {
    engine: "mysql",
    port: 33069,
    database: "dg_main",
    schema: "dg_main",
    username: "root",
    password: "dg_root_password",
    quote: (name) => `\`${name.replace(/`/g, "``")}\``,
  },
  {
    engine: "mariadb",
    port: 33079,
    database: "dg_main",
    schema: "dg_main",
    username: "root",
    password: "dg_root_password",
    quote: (name) => `\`${name.replace(/`/g, "``")}\``,
  },
];

test.describe.configure({ mode: "serial" });

function newSession(
  playwright: PlaywrightWorkerArgs["playwright"],
  options?: { origin?: string | null },
): Promise<APIRequestContext> {
  const origin = options && "origin" in options ? options.origin : BASE_URL;
  return playwright.request.newContext({
    baseURL: API_URL,
    extraHTTPHeaders: origin ? { Origin: origin } : {},
  });
}

async function connectSession(
  request: APIRequestContext,
  engine: EngineFixture,
  connectionId: string,
): Promise<void> {
  const res = await request.post("/api/db/connections", {
    data: {
      action: "connect",
      config: {
        id: connectionId,
        name: `HTTP ${engine.engine} ${connectionId}`,
        engine: engine.engine,
        host: "127.0.0.1",
        port: engine.port,
        database: engine.database,
        username: engine.username,
        password: engine.password,
        sslMode: "disable",
      },
    },
  });
  expect(res.status(), await res.text()).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(true);
}

async function execSql(
  request: APIRequestContext,
  engine: EngineFixture,
  connectionId: string,
  sql: string,
): Promise<{
  status: number;
  body: {
    ok: boolean;
    error?: string;
    result?: {
      columns: Array<{ name: string; dataType: string }>;
      rows: Record<string, unknown>[];
      rowCount: number;
      affectedRows?: number;
      executionTimeMs: number;
      statusMessage?: string;
    };
  };
}> {
  const res = await request.post("/api/db/query", {
    data: {
      connectionId,
      database: engine.database,
      schema: engine.schema,
      sql,
    },
  });
  return { status: res.status(), body: await res.json() };
}

async function gridEdit(
  request: APIRequestContext,
  engine: EngineFixture,
  connectionId: string,
  table: string,
  operations: unknown[],
) {
  const res = await request.post("/api/db/grid-edit", {
    data: {
      connectionId,
      database: engine.database,
      schema: engine.schema,
      table,
      operations,
    },
  });
  return { status: res.status(), body: await res.json() };
}

function qualified(engine: EngineFixture, table: string): string {
  return `${engine.quote(engine.schema)}.${engine.quote(table)}`;
}

async function createGridTables(
  request: APIRequestContext,
  engine: EngineFixture,
  connectionId: string,
  suffix: string,
): Promise<{ table: string; noPkTable: string }> {
  const table = `p9_grid_${suffix}`;
  const noPkTable = `p9_nopk_${suffix}`;
  const isPg = engine.engine === "postgresql";
  const sql = isPg
    ? `
      DROP TABLE IF EXISTS ${qualified(engine, table)};
      DROP TABLE IF EXISTS ${qualified(engine, noPkTable)};
      CREATE TABLE ${qualified(engine, table)} (
        id1 integer NOT NULL,
        id2 text NOT NULL,
        name text,
        meta jsonb,
        amount numeric(12,3),
        d date,
        ts timestamp(3),
        bin bytea,
        PRIMARY KEY (id1, id2)
      );
      CREATE TABLE ${qualified(engine, noPkTable)} (id integer, val text);
    `
    : `
      DROP TABLE IF EXISTS ${qualified(engine, table)};
      DROP TABLE IF EXISTS ${qualified(engine, noPkTable)};
      CREATE TABLE ${qualified(engine, table)} (
        id1 INT NOT NULL,
        id2 VARCHAR(32) NOT NULL,
        name VARCHAR(64) NULL,
        meta JSON NULL,
        amount DECIMAL(12,3) NULL,
        d DATE NULL,
        ts DATETIME(3) NULL,
        bin VARBINARY(16) NULL,
        PRIMARY KEY (id1, id2)
      ) ENGINE=InnoDB;
      CREATE TABLE ${qualified(engine, noPkTable)} (
        id INT,
        val VARCHAR(32)
      ) ENGINE=InnoDB;
    `;
  // PostgreSQL allows multi-statement simple queries; MySQL deliberately does not.
  if (isPg) {
    const res = await execSql(request, engine, connectionId, sql);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  } else {
    for (const statement of sql
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean)) {
      const res = await execSql(request, engine, connectionId, statement);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    }
  }
  return { table, noPkTable };
}

test.describe("HTTP Grid Edit Integration", () => {
  for (const engine of ENGINES) {
    test(`${engine.engine}: composite PK insert/update/delete/select and value coercion`, async ({
      playwright,
    }) => {
      const session = await newSession(playwright);
      try {
        const connectionId = `p9-http-${engine.engine}-${Date.now()}`;
        await connectSession(session, engine, connectionId);
        const { table } = await createGridTables(
          session,
          engine,
          connectionId,
          `crud_${Date.now()}`,
        );

        const insert1 = await gridEdit(session, engine, connectionId, table, [
          {
            type: "insert",
            values: {
              id1: 1,
              id2: "alpha",
              name: "Alpha",
              meta: '{"k":1}',
              amount: 12.345,
              d: "2026-12-24",
              ts: "2026-12-24 10:20:30.123",
              bin: "0x0102ff",
            },
          },
          {
            type: "insert",
            values: {
              id1: 1,
              id2: "beta",
              name: null,
              meta: null,
              amount: null,
              d: null,
              ts: null,
              bin: null,
            },
          },
        ]);
        expect(insert1.status, JSON.stringify(insert1.body)).toBe(200);
        expect(insert1.body).toMatchObject({
          ok: true,
          appliedCount: 2,
          affectedRows: 2,
        });
        expect(insert1.body.results).toEqual([
          { index: 0, type: "insert", affectedRows: 1 },
          { index: 1, type: "insert", affectedRows: 1 },
        ]);

        const selected = await execSql(
          session,
          engine,
          connectionId,
          `SELECT * FROM ${qualified(engine, table)} ORDER BY id1, id2;`,
        );
        expect(selected.status).toBe(200);
        expect(selected.body.result?.rowCount).toBe(2);
        const rows = selected.body.result!.rows;
        expect(rows[0].id1).toBe(1);
        expect(rows[0].id2).toBe("alpha");
        expect(rows[0].name).toBe("Alpha");
        expect(JSON.parse(String(rows[0].meta))).toEqual({ k: 1 });
        expect(String(rows[0].amount)).toBe("12.345");
        expect(rows[0].d).toBe("2026-12-24");
        expect(rows[0].ts).toBe("2026-12-24 10:20:30.123");
        expect(rows[0].bin).toBe("0x0102ff");
        expect(rows[1].name).toBeNull();
        expect(rows[1].meta).toBeNull();
        expect(rows[1].amount).toBeNull();
        expect(rows[1].d).toBeNull();
        expect(rows[1].ts).toBeNull();
        expect(rows[1].bin).toBeNull();

        // Update using composite PK + optimistic expected values, with ISO input
        const update = await gridEdit(session, engine, connectionId, table, [
          {
            type: "update",
            pkValues: { id1: 1, id2: "alpha" },
            changes: { name: "Alpha 2", amount: 99.5, ts: "2026-12-24T11:22:33.456Z" },
            expectedValues: {
              name: "Alpha",
              amount: 12.345,
              ts: "2026-12-24 10:20:30.123",
            },
          },
        ]);
        expect(update.status, JSON.stringify(update.body)).toBe(200);
        expect(update.body).toMatchObject({
          ok: true,
          appliedCount: 1,
          affectedRows: 1,
          results: [{ index: 0, type: "update", affectedRows: 1 }],
        });

        const afterUpdate = await execSql(
          session,
          engine,
          connectionId,
          `SELECT name, amount, ts FROM ${qualified(engine, table)} WHERE id1 = 1 AND id2 = 'alpha';`,
        );
        const updated = afterUpdate.body.result!.rows[0];
        expect(updated.name).toBe("Alpha 2");
        expect(String(updated.amount)).toBe("99.500");
        expect(updated.ts).toBe("2026-12-24 11:22:33.456");

        // NULL via update with expectedValues
        const nullUpdate = await gridEdit(session, engine, connectionId, table, [
          {
            type: "update",
            pkValues: { id1: 1, id2: "alpha" },
            changes: { name: null },
            expectedValues: { name: "Alpha 2" },
          },
        ]);
        expect(nullUpdate.status, JSON.stringify(nullUpdate.body)).toBe(200);
        const afterNull = await execSql(
          session,
          engine,
          connectionId,
          `SELECT name FROM ${qualified(engine, table)} WHERE id1 = 1 AND id2 = 'alpha';`,
        );
        expect(afterNull.body.result!.rows[0].name).toBeNull();

        // Delete using full composite PK + expected values
        const del = await gridEdit(session, engine, connectionId, table, [
          {
            type: "delete",
            pkValues: { id1: 1, id2: "beta" },
            expectedValues: {
              id1: 1,
              id2: "beta",
              name: null,
              meta: null,
              amount: null,
              d: null,
              ts: null,
              bin: null,
            },
          },
        ]);
        expect(del.status, JSON.stringify(del.body)).toBe(200);
        expect(del.body).toMatchObject({
          ok: true,
          appliedCount: 1,
          affectedRows: 1,
          results: [{ index: 0, type: "delete", affectedRows: 1 }],
        });
        const remaining = await execSql(
          session,
          engine,
          connectionId,
          `SELECT id2 FROM ${qualified(engine, table)} ORDER BY id2;`,
        );
        expect(remaining.body.result!.rows.map((r) => r.id2)).toEqual(["alpha"]);

        // Batch insert/update/delete in one transaction (delete sees the
        // row inserted earlier in the same transaction).
        const batch = await gridEdit(session, engine, connectionId, table, [
          { type: "insert", values: { id1: 2, id2: "x", name: "Batch" } },
          {
            type: "update",
            pkValues: { id1: 1, id2: "alpha" },
            changes: { name: "Batch Alpha" },
          },
          { type: "delete", pkValues: { id1: 2, id2: "x" } },
        ]);
        expect(batch.status, JSON.stringify(batch.body)).toBe(200);
        expect(batch.body).toMatchObject({
          ok: true,
          appliedCount: 3,
          affectedRows: 3,
        });
        const afterBatch = await execSql(
          session,
          engine,
          connectionId,
          `SELECT id1, id2, name FROM ${qualified(engine, table)} ORDER BY id1, id2;`,
        );
        expect(afterBatch.body.result!.rows).toEqual([
          { id1: 1, id2: "alpha", name: "Batch Alpha" },
        ]);
      } finally {
        await session.dispose();
      }
    });

    test(`${engine.engine}: rejects no-PK updates/deletes, invalid columns, and conflicting PKs`, async ({
      playwright,
    }) => {
      const session = await newSession(playwright);
      try {
        const connectionId = `p9-http-${engine.engine}-${Date.now()}-reject`;
        await connectSession(session, engine, connectionId);
        const { table, noPkTable } = await createGridTables(
          session,
          engine,
          connectionId,
          `reject_${Date.now()}`,
        );

        // Insert into a table with no primary key is allowed
        const noPkInsert = await gridEdit(session, engine, connectionId, noPkTable, [
          { type: "insert", values: { id: 1, val: "a" } },
        ]);
        expect(noPkInsert.status, JSON.stringify(noPkInsert.body)).toBe(200);

        const noPkUpdate = await gridEdit(session, engine, connectionId, noPkTable, [
          { type: "update", pkValues: { id: 1 }, changes: { val: "b" } },
        ]);
        expect(noPkUpdate.status).toBe(400);
        expect(noPkUpdate.body.error).toMatch(/has no primary key/i);

        const noPkDelete = await gridEdit(session, engine, connectionId, noPkTable, [
          { type: "delete", pkValues: { id: 1 } },
        ]);
        expect(noPkDelete.status).toBe(400);
        expect(noPkDelete.body.error).toMatch(/has no primary key/i);

        // Invalid columns on insert
        const badInsert = await gridEdit(session, engine, connectionId, table, [
          { type: "insert", values: { id1: 1, id2: "a", nope: "x" } },
        ]);
        expect(badInsert.status).toBe(400);
        expect(badInsert.body.error).toMatch(
          /Invalid column\(s\) in Operation 1 \(insert\) values.*"nope"/,
        );

        // Invalid column on update changes
        const badUpdateCol = await gridEdit(session, engine, connectionId, table, [
          { type: "update", pkValues: { id1: 1, id2: "a" }, changes: { ghost: "x" } },
        ]);
        expect(badUpdateCol.status).toBe(400);
        expect(badUpdateCol.body.error).toMatch(
          /Invalid column\(s\) in Operation 1 \(update\) changes.*"ghost"/,
        );

        // Non-PK / missing PK / NULL PK values
        const nonPk = await gridEdit(session, engine, connectionId, table, [
          {
            type: "update",
            pkValues: { id1: 1, id2: "a", name: "x" },
            changes: { name: "y" },
          },
        ]);
        expect(nonPk.status).toBe(400);
        expect(nonPk.body.error).toMatch(/non-primary-key column/i);

        const missingPk = await gridEdit(session, engine, connectionId, table, [
          { type: "delete", pkValues: { id1: 1 } },
        ]);
        expect(missingPk.status).toBe(400);
        expect(missingPk.body.error).toMatch(/missing primary key value for "id2"/i);

        const nullPk = await gridEdit(session, engine, connectionId, table, [
          { type: "delete", pkValues: { id1: 1, id2: null } },
        ]);
        expect(nullPk.status).toBe(400);
        expect(nullPk.body.error).toMatch(/cannot be NULL/i);

        // Unknown table -> 404
        const missingTable = await gridEdit(
          session,
          engine,
          connectionId,
          `p9_missing_${Date.now()}`,
          [{ type: "insert", values: { id: 1 } }],
        );
        expect(missingTable.status).toBe(404);
        expect(missingTable.body.error).toMatch(/not found|no columns/i);

        // Conflicting PK batch must roll back the whole batch
        const conflictBatch = await gridEdit(session, engine, connectionId, table, [
          { type: "insert", values: { id1: 1, id2: "first", name: "should roll back" } },
          { type: "insert", values: { id1: 1, id2: "first", name: "duplicate" } },
        ]);
        expect(conflictBatch.status).toBeGreaterThanOrEqual(400);
        expect(conflictBatch.body.ok).toBe(false);
        const afterConflict = await execSql(
          session,
          engine,
          connectionId,
          `SELECT COUNT(*) AS n FROM ${qualified(engine, table)};`,
        );
        expect(Number(afterConflict.body.result!.rows[0].n)).toBe(0);
      } finally {
        await session.dispose();
      }
    });

    test(`${engine.engine}: detects stale/concurrent modification and rolls back batches`, async ({
      playwright,
    }) => {
      const session = await newSession(playwright);
      try {
        const connectionId = `p9-http-${engine.engine}-${Date.now()}-stale`;
        await connectSession(session, engine, connectionId);
        const { table } = await createGridTables(
          session,
          engine,
          connectionId,
          `stale_${Date.now()}`,
        );

        const seed = await gridEdit(session, engine, connectionId, table, [
          {
            type: "insert",
            values: { id1: 1, id2: "row", name: "original", amount: 10 },
          },
          { type: "insert", values: { id1: 2, id2: "row2", name: "second", amount: 20 } },
        ]);
        expect(seed.status, JSON.stringify(seed.body)).toBe(200);

        // Another writer changes the row before our optimistic update arrives.
        const concurrent = await execSql(
          session,
          engine,
          connectionId,
          `UPDATE ${qualified(engine, table)} SET name = 'changed elsewhere' WHERE id1 = 1 AND id2 = 'row';`,
        );
        expect(concurrent.status).toBe(200);

        const staleUpdate = await gridEdit(session, engine, connectionId, table, [
          {
            type: "update",
            pkValues: { id1: 1, id2: "row" },
            changes: { name: "mine" },
            expectedValues: { name: "original" },
          },
        ]);
        expect(staleUpdate.status).toBe(409);
        expect(staleUpdate.body.error).toMatch(
          /stale|modified.*another session|matched 0 rows/i,
        );

        const afterStale = await execSql(
          session,
          engine,
          connectionId,
          `SELECT name FROM ${qualified(engine, table)} WHERE id1 = 1 AND id2 = 'row';`,
        );
        expect(afterStale.body.result!.rows[0].name).toBe("changed elsewhere");

        const staleDelete = await gridEdit(session, engine, connectionId, table, [
          {
            type: "delete",
            pkValues: { id1: 2, id2: "row2" },
            expectedValues: { name: "wrong snapshot", amount: 20 },
          },
        ]);
        expect(staleDelete.status).toBe(409);
        expect(staleDelete.body.error).toMatch(
          /stale|modified.*another session|matched 0 rows/i,
        );

        // Batch: valid INSERT + stale UPDATE -> 409 and INSERT is rolled back.
        const rollbackBatch = await gridEdit(session, engine, connectionId, table, [
          { type: "insert", values: { id1: 3, id2: "new", name: "must rollback" } },
          {
            type: "update",
            pkValues: { id1: 2, id2: "row2" },
            changes: { name: "nope" },
            expectedValues: { name: "stale snapshot" },
          },
        ]);
        expect(rollbackBatch.status).toBe(409);
        expect(rollbackBatch.body.error).toMatch(/Batch rolled back/i);

        const afterBatch = await execSql(
          session,
          engine,
          connectionId,
          `SELECT COUNT(*) AS n FROM ${qualified(engine, table)} WHERE id1 = 3;`,
        );
        expect(Number(afterBatch.body.result!.rows[0].n)).toBe(0);

        // Row 2 must also still have its original value.
        const row2 = await execSql(
          session,
          engine,
          connectionId,
          `SELECT name FROM ${qualified(engine, table)} WHERE id1 = 2 AND id2 = 'row2';`,
        );
        expect(row2.body.result!.rows[0].name).toBe("second");
      } finally {
        await session.dispose();
      }
    });
  }
});

test.describe("HTTP CSRF and Session Isolation", () => {
  test("rejects missing Origin and cross-origin mutations", async ({ playwright }) => {
    const noOrigin = await newSession(playwright, { origin: null });
    const crossOrigin = await newSession(playwright, { origin: "http://evil.example" });
    try {
      const missing = await noOrigin.post("/api/db/connections", {
        data: {
          action: "test",
          config: {
            id: "csrf-test",
            name: "csrf",
            engine: "postgresql",
            host: "127.0.0.1",
            port: 54329,
            database: "dg_main",
            username: "dg_test",
            password: "dg_test_password",
            sslMode: "disable",
          },
        },
      });
      expect(missing.status()).toBe(403);
      expect((await missing.json()).error).toMatch(/Missing Origin/i);

      const cross = await crossOrigin.post("/api/db/connections", {
        data: {
          action: "test",
          config: {
            id: "csrf-test",
            name: "csrf",
            engine: "postgresql",
            host: "127.0.0.1",
            port: 54329,
            database: "dg_main",
            username: "dg_test",
            password: "dg_test_password",
            sslMode: "disable",
          },
        },
      });
      expect(cross.status()).toBe(403);
      expect((await cross.json()).error).toMatch(/Cross-origin/i);
    } finally {
      await noOrigin.dispose();
      await crossOrigin.dispose();
    }
  });

  test("blocks cross-session access to connections, queries, cancels, transactions and grid edits", async ({
    playwright,
  }) => {
    const pg = ENGINES[0];
    const sessionA = await newSession(playwright);
    const sessionB = await newSession(playwright);
    try {
      await sessionB.post("/api/auth/session");
      const connectionId = `p9-http-isolation-${Date.now()}`;
      await connectSession(sessionA, pg, connectionId);
      const { table } = await createGridTables(
        sessionA,
        pg,
        connectionId,
        `iso_${Date.now()}`,
      );

      const foreignEdit = await gridEdit(sessionB, pg, connectionId, table, [
        { type: "insert", values: { id1: 9, id2: "intruder", name: "nope" } },
      ]);
      expect(foreignEdit.status).toBe(403);
      expect(foreignEdit.body.error).toMatch(/Unauthorized/i);

      const foreignQuery = await sessionB.post("/api/db/query", {
        data: {
          connectionId,
          database: pg.database,
          schema: pg.schema,
          sql: "SELECT 1;",
        },
      });
      expect(foreignQuery.status()).toBe(403);

      const foreignDiscover = await sessionB.post("/api/db/discover", {
        data: { connectionId, action: "databases" },
      });
      expect(foreignDiscover.status()).toBe(403);

      const txBegin = await sessionA.post("/api/db/transaction", {
        data: { action: "begin", connectionId, database: pg.database, schema: pg.schema },
      });
      expect(txBegin.status()).toBe(200);
      const tx = await txBegin.json();
      expect(tx.ok).toBe(true);

      const foreignCommit = await sessionB.post("/api/db/transaction", {
        data: { action: "commit", transactionId: tx.transactionId },
      });
      expect(foreignCommit.status()).toBe(403);
      expect((await foreignCommit.json()).error).toMatch(/Unauthorized/i);

      const rollback = await sessionA.post("/api/db/transaction", {
        data: { action: "rollback", transactionId: tx.transactionId },
      });
      expect(rollback.status()).toBe(200);

      // Cross-session cancel of a live query
      const executionId = `p9-http-cancel-${Date.now()}`;
      const running = sessionA.post("/api/db/query", {
        data: {
          connectionId,
          database: pg.database,
          schema: pg.schema,
          sql: "SELECT pg_sleep(5);",
          executionId,
        },
      });
      await new Promise((r) => setTimeout(r, 400));
      const foreignCancel = await sessionB.post("/api/db/query/cancel", {
        data: { executionId },
      });
      expect(foreignCancel.status()).toBe(403);
      const ownCancel = await sessionA.post("/api/db/query/cancel", {
        data: { executionId },
      });
      expect(ownCancel.status()).toBe(200);
      const ownCancelBody = await ownCancel.json();
      expect(ownCancelBody.ok, JSON.stringify(ownCancelBody)).toBe(true);
      const runningRes = await running;
      expect(runningRes.status()).toBe(400);

      // Foreign delete is rejected too
      const foreignDelete = await sessionB.delete(
        `/api/db/connections?id=${encodeURIComponent(connectionId)}`,
      );
      expect(foreignDelete.status()).toBe(403);
    } finally {
      await sessionA.dispose();
      await sessionB.dispose();
    }
  });
});
