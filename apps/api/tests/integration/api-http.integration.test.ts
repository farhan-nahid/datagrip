import { afterAll, describe, expect, it } from "bun:test";
import { app } from "../../src/app";
import { cleanupAllManagedState, closeAllPools } from "../../src/database";
import { clearAllSessionsForTest } from "../../src/services/session.service";

const ORIGIN = "http://localhost:3000";
const HOST = "localhost:4000";

function extractCookie(res: Response): string {
  const header = res.headers.get("set-cookie") ?? "";
  const match = header.match(/datagrip_session=([^;]+)/);
  if (!match) throw new Error("Missing datagrip_session cookie");
  return match[1];
}

const ENGINES = [
  {
    name: "PostgreSQL 18",
    id: "http-int-pg",
    engine: "postgresql" as const,
    port: 54329,
    schema: "public",
    table: "http_int_items",
    createTableSql:
      "CREATE TABLE IF NOT EXISTS http_int_items (id int PRIMARY KEY, label text NOT NULL)",
  },
  {
    name: "MySQL 8.4",
    id: "http-int-mysql",
    engine: "mysql" as const,
    port: 33069,
    schema: "dg_main",
    table: "http_int_items",
    createTableSql:
      "CREATE TABLE IF NOT EXISTS http_int_items (id INT PRIMARY KEY, label VARCHAR(100) NOT NULL)",
  },
  {
    name: "MariaDB 11",
    id: "http-int-maria",
    engine: "mariadb" as const,
    port: 33079,
    schema: "dg_main",
    table: "http_int_items",
    createTableSql:
      "CREATE TABLE IF NOT EXISTS http_int_items (id INT PRIMARY KEY, label VARCHAR(100) NOT NULL)",
  },
];

afterAll(async () => {
  await cleanupAllManagedState();
  await closeAllPools();
  clearAllSessionsForTest();
});

describe("Hono HTTP API Integration (PostgreSQL 18, MySQL 8.4, MariaDB 11)", () => {
  for (const eng of ENGINES) {
    it(`${eng.name}: full HTTP lifecycle (auth, connect, discover, query, transaction, grid-edit, objects, isolation)`, async () => {
      // 1. Create two isolated sessions
      const authA = await app.request("/api/auth/session", {
        method: "POST",
        headers: { Origin: ORIGIN, Host: HOST },
      });
      expect(authA.status).toBe(200);
      const cookieA = `datagrip_session=${extractCookie(authA)}`;

      const authB = await app.request("/api/auth/session", {
        method: "POST",
        headers: { Origin: ORIGIN, Host: HOST },
      });
      expect(authB.status).toBe(200);
      const cookieB = `datagrip_session=${extractCookie(authB)}`;

      // 2. Connect
      const connectRes = await app.request("/api/db/connections", {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Host: HOST,
          "Content-Type": "application/json",
          Cookie: cookieA,
        },
        body: JSON.stringify({
          action: "connect",
          config: {
            id: eng.id,
            name: eng.name,
            engine: eng.engine,
            host: "127.0.0.1",
            port: eng.port,
            database: "dg_main",
            username: "dg_test",
            password: "dg_test_password",
            sslMode: "disable",
          },
        }),
      });
      expect(connectRes.status).toBe(200);

      // 3. Session isolation check
      const foreignQuery = await app.request("/api/db/query", {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Host: HOST,
          "Content-Type": "application/json",
          Cookie: cookieB,
        },
        body: JSON.stringify({
          connectionId: eng.id,
          database: "dg_main",
          sql: "SELECT 1",
        }),
      });
      expect(foreignQuery.status).toBe(403);

      // 4. Create table, truncate, discover
      const createRes = await app.request("/api/db/query", {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Host: HOST,
          "Content-Type": "application/json",
          Cookie: cookieA,
        },
        body: JSON.stringify({
          connectionId: eng.id,
          database: "dg_main",
          schema: eng.schema,
          sql: eng.createTableSql,
        }),
      });
      expect(createRes.status).toBe(200);

      const truncateRes = await app.request("/api/db/objects", {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Host: HOST,
          "Content-Type": "application/json",
          Cookie: cookieA,
        },
        body: JSON.stringify({
          connectionId: eng.id,
          operation: "truncate",
          database: "dg_main",
          schema: eng.schema,
          table: eng.table,
        }),
      });
      expect(truncateRes.status).toBe(200);

      const discoverRes = await app.request("/api/db/discover", {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Host: HOST,
          "Content-Type": "application/json",
          Cookie: cookieA,
        },
        body: JSON.stringify({
          connectionId: eng.id,
          action: "columns",
          database: "dg_main",
          schema: eng.schema,
          table: eng.table,
        }),
      });
      expect(discoverRes.status).toBe(200);

      // 5. Grid-edit insert + update
      const gridRes = await app.request("/api/db/grid-edit", {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Host: HOST,
          "Content-Type": "application/json",
          Cookie: cookieA,
        },
        body: JSON.stringify({
          connectionId: eng.id,
          database: "dg_main",
          schema: eng.schema,
          table: eng.table,
          operations: [
            { type: "insert", values: { id: 1, label: "alpha" } },
            { type: "update", pkValues: { id: 1 }, changes: { label: "beta" } },
          ],
        }),
      });
      expect(gridRes.status).toBe(200);
      expect((await gridRes.json()).appliedCount).toBe(2);

      // 6. Transaction begin + status + rollback
      const txBegin = await app.request("/api/db/transaction", {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Host: HOST,
          "Content-Type": "application/json",
          Cookie: cookieA,
        },
        body: JSON.stringify({
          action: "begin",
          connectionId: eng.id,
          database: "dg_main",
          schema: eng.schema,
        }),
      });
      expect(txBegin.status).toBe(200);
      const { transactionId } = (await txBegin.json()) as { transactionId: string };

      const txStatus = await app.request(`/api/db/transaction/${transactionId}`, {
        headers: { Cookie: cookieA },
      });
      expect(txStatus.status).toBe(200);
      expect((await txStatus.json()).status).toBe("active");

      const txRollback = await app.request("/api/db/transaction", {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Host: HOST,
          "Content-Type": "application/json",
          Cookie: cookieA,
        },
        body: JSON.stringify({ action: "rollback", transactionId }),
      });
      expect(txRollback.status).toBe(200);

      // 7. Disconnect
      const disconnectRes = await app.request(
        `/api/db/connections/${eng.id}`,
        {
          method: "DELETE",
          headers: { Origin: ORIGIN, Host: HOST, Cookie: cookieA },
        },
      );
      expect(disconnectRes.status).toBe(200);
    });
  }
});
