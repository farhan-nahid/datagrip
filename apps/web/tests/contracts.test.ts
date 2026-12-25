import {
  API_ERROR_HTTP_STATUS,
  type ApiResponse,
  apiErrorResponseSchema,
  apiOkBaseSchema,
  backendQueryResultSchema,
  cancelQueryRequestSchema,
  connectionActionSchema,
  connectionConnectResponseSchema,
  connectionDeleteResponseSchema,
  connectionDisconnectResponseSchema,
  connectionTestResponseSchema,
  discoverColumnsResponseSchema,
  discoverDatabasesResponseSchema,
  discoverDdlResponseSchema,
  discoverPropertiesResponseSchema,
  discoverRequestSchema,
  discoverSchemaObjectsResponseSchema,
  discoverSchemasResponseSchema,
  GRID_EDIT_MAX_OPERATIONS,
  gridEditRequestSchema,
  gridEditResponseSchema,
  objectsRequestSchema,
  objectsResponseSchema,
  paginationMetadataSchema,
  paginationRequestSchema,
  queryCancelResponseSchema,
  queryExecuteResponseSchema,
  queryRequestSchema,
  transactionBeginResponseSchema,
  transactionCommitResponseSchema,
  transactionRequestSchema,
  transactionRollbackResponseSchema,
} from "@datagrip/contracts";
import { describe, expect, it } from "vitest";

describe("Shared API Contracts (@datagrip/contracts)", () => {
  it("accepts valid connection requests across supported engines", () => {
    for (const engine of ["postgresql", "mysql", "mariadb"] as const) {
      const parsed = connectionActionSchema.safeParse({
        action: "connect",
        config: {
          id: `conn-${engine}`,
          name: `Test ${engine}`,
          engine,
          host: "127.0.0.1",
          port: engine === "postgresql" ? 5432 : 3306,
          database: "dg_main",
          username: "dg_test",
          password: "secret",
          sslMode: "disable",
        },
      });
      expect(parsed.success).toBe(true);
    }
  });

  it("rejects invalid connection requests (invalid port, empty host, bad sslMode)", () => {
    expect(
      connectionActionSchema.safeParse({
        action: "connect",
        config: {
          id: "c1",
          name: "Bad Port",
          engine: "postgresql",
          host: "127.0.0.1",
          port: 70000,
          database: "dg_main",
          username: "dg_test",
          sslMode: "disable",
        },
      }).success,
    ).toBe(false);

    expect(
      connectionActionSchema.safeParse({
        action: "test",
        config: {
          id: "c1",
          name: "Empty Host",
          engine: "mysql",
          host: "",
          port: 3306,
          database: "dg_main",
          username: "dg_test",
          sslMode: "require",
        },
      }).success,
    ).toBe(false);

    expect(
      connectionActionSchema.safeParse({
        action: "disconnect",
        config: {
          id: "c1",
          name: "Bad SSL",
          engine: "mariadb",
          host: "localhost",
          port: 3306,
          database: "dg_main",
          username: "dg_test",
          sslMode: "invalid-mode",
        },
      }).success,
    ).toBe(false);
  });

  it("accepts valid query and cancel requests", () => {
    const query = queryRequestSchema.safeParse({
      connectionId: "conn-1",
      database: "dg_main",
      schema: "public",
      sql: "SELECT 1;",
      executionId: "exec-1",
      transactionId: "tx-1",
      timeoutMs: 30_000,
      limit: 500,
      offset: 0,
    });
    expect(query.success).toBe(true);

    const cancel = cancelQueryRequestSchema.safeParse({ executionId: "exec-1" });
    expect(cancel.success).toBe(true);
  });

  it("rejects invalid query requests (empty sql, out-of-range timeout, empty executionId)", () => {
    expect(
      queryRequestSchema.safeParse({
        connectionId: "conn-1",
        database: "dg_main",
        sql: "",
      }).success,
    ).toBe(false);

    expect(
      queryRequestSchema.safeParse({
        connectionId: "conn-1",
        database: "dg_main",
        sql: "SELECT 1",
        timeoutMs: 100,
      }).success,
    ).toBe(false);

    expect(
      queryRequestSchema.safeParse({
        connectionId: "conn-1",
        database: "dg_main",
        sql: "SELECT 1",
        timeoutMs: 300_001,
      }).success,
    ).toBe(false);

    expect(cancelQueryRequestSchema.safeParse({ executionId: "" }).success).toBe(false);
  });

  it("enforces pagination boundaries", () => {
    expect(paginationRequestSchema.safeParse({ limit: 1, offset: 0 }).success).toBe(true);
    expect(
      paginationRequestSchema.safeParse({ limit: 100_000, offset: 1_000_000_000 })
        .success,
    ).toBe(true);

    expect(paginationRequestSchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(paginationRequestSchema.safeParse({ limit: 100_001 }).success).toBe(false);
    expect(paginationRequestSchema.safeParse({ offset: -1 }).success).toBe(false);
    expect(paginationRequestSchema.safeParse({ offset: 1_000_000_001 }).success).toBe(
      false,
    );
  });

  it("validates transaction begin, commit, and rollback operations", () => {
    expect(
      transactionRequestSchema.safeParse({
        action: "begin",
        connectionId: "conn-1",
        database: "dg_main",
        schema: "public",
      }).success,
    ).toBe(true);

    expect(
      transactionRequestSchema.safeParse({
        action: "commit",
        transactionId: "tx-123",
      }).success,
    ).toBe(true);

    expect(
      transactionRequestSchema.safeParse({
        action: "rollback",
        transactionId: "tx-123",
      }).success,
    ).toBe(true);

    expect(
      transactionRequestSchema.safeParse({
        action: "commit",
        transactionId: "",
      }).success,
    ).toBe(false);
  });

  it("rejects invalid object and discover operations", () => {
    expect(
      objectsRequestSchema.safeParse({
        connectionId: "conn-1",
        operation: "drop",
        input: {
          kind: "function",
          database: "dg_main",
          name: "my_fn",
        },
      }).success,
    ).toBe(false);

    expect(
      objectsRequestSchema.safeParse({
        connectionId: "conn-1",
        operation: "truncate",
        database: "dg_main",
        schema: "public",
        table: "",
      }).success,
    ).toBe(false);

    expect(
      discoverRequestSchema.safeParse({
        connectionId: "conn-1",
        action: "unknown-action",
      }).success,
    ).toBe(false);
  });

  it("enforces grid edit batch size limits (1..500) and finite cell values", () => {
    const emptyBatch = gridEditRequestSchema.safeParse({
      connectionId: "conn-1",
      database: "dg_main",
      schema: "public",
      table: "users",
      operations: [],
    });
    expect(emptyBatch.success).toBe(false);

    const ops500 = Array.from({ length: GRID_EDIT_MAX_OPERATIONS }, (_, idx) => ({
      type: "insert" as const,
      values: { id: idx + 1, name: `user-${idx}` },
    }));
    expect(
      gridEditRequestSchema.safeParse({
        connectionId: "conn-1",
        database: "dg_main",
        schema: "public",
        table: "users",
        operations: ops500,
      }).success,
    ).toBe(true);

    const ops501 = [...ops500, { type: "insert" as const, values: { id: 501 } }];
    expect(
      gridEditRequestSchema.safeParse({
        connectionId: "conn-1",
        database: "dg_main",
        schema: "public",
        table: "users",
        operations: ops501,
      }).success,
    ).toBe(false);

    expect(
      gridEditRequestSchema.safeParse({
        connectionId: "conn-1",
        database: "dg_main",
        schema: "public",
        table: "users",
        operations: [{ type: "insert", values: { score: Number.NaN } }],
      }).success,
    ).toBe(false);
  });

  it("supports stale edit conflict contract (expectedValues + HTTP 409)", () => {
    const parsed = gridEditRequestSchema.safeParse({
      connectionId: "conn-1",
      database: "dg_main",
      schema: "public",
      table: "users",
      operations: [
        {
          type: "update",
          pkValues: { id: 1 },
          changes: { name: "Updated" },
          expectedValues: { name: "Original" },
        },
      ],
    });
    expect(parsed.success).toBe(true);
    expect(API_ERROR_HTTP_STATUS.CONFLICT).toBe(409);
  });

  it("validates success and error response conventions", () => {
    expect(apiOkBaseSchema.safeParse({ ok: true }).success).toBe(true);
    expect(
      apiErrorResponseSchema.safeParse({ ok: false, error: "Not found" }).success,
    ).toBe(true);

    const gridRes = gridEditResponseSchema.safeParse({
      ok: true,
      appliedCount: 1,
      affectedRows: 1,
      results: [{ index: 0, type: "update", affectedRows: 1 }],
    });
    expect(gridRes.success).toBe(true);

    const typedSuccess: ApiResponse<{ count: number }> = { ok: true, count: 1 };
    const typedError: ApiResponse<{ count: number }> = { ok: false, error: "boom" };
    expect(typedSuccess.ok).toBe(true);
    expect(typedError.ok).toBe(false);
  });

  it("validates connection test, connect, disconnect, and delete response schemas", () => {
    expect(
      connectionTestResponseSchema.safeParse({
        ok: true,
        version: "PostgreSQL 18.0",
        latencyMs: 12.4,
      }).success,
    ).toBe(true);

    expect(
      connectionConnectResponseSchema.safeParse({
        ok: true,
        version: "PostgreSQL 18.0",
        latencyMs: 15.2,
        initialDatabase: {
          name: "dg_main",
          owner: "dg_test",
          encoding: "UTF8",
          allowConnect: true,
          isTemplate: false,
        },
      }).success,
    ).toBe(true);

    expect(connectionDisconnectResponseSchema.safeParse({ ok: true }).success).toBe(true);
    expect(connectionDeleteResponseSchema.safeParse({ ok: true }).success).toBe(true);

    expect(
      connectionConnectResponseSchema.safeParse({
        ok: true,
        version: "PostgreSQL 18.0",
        latencyMs: 10,
      }).success,
    ).toBe(false);
  });

  it("validates all discovery response schemas and rejects malformed payloads", () => {
    expect(
      discoverDatabasesResponseSchema.safeParse({
        ok: true,
        databases: [
          {
            name: "dg_main",
            owner: "dg_test",
            encoding: "UTF8",
            allowConnect: true,
            isTemplate: false,
            sizeBytes: 8192,
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      discoverSchemasResponseSchema.safeParse({
        ok: true,
        schemas: [{ name: "public", owner: "pg_database_owner", isSystem: false }],
      }).success,
    ).toBe(true);

    expect(
      discoverSchemaObjectsResponseSchema.safeParse({
        ok: true,
        objects: {
          tables: [{ name: "users", rowCount: 10, sizeBytes: 4096 }],
          views: [
            {
              id: "v-1",
              name: "active_users",
              columns: [{ name: "id", dataType: "integer", nullable: false }],
              definition: "SELECT id FROM users",
            },
          ],
          functions: [],
          procedures: [],
          sequences: [],
          types: [],
        },
      }).success,
    ).toBe(true);

    expect(
      discoverColumnsResponseSchema.safeParse({
        ok: true,
        details: {
          columns: [
            { name: "id", dataType: "integer", nullable: false, isPrimaryKey: true },
          ],
          indexes: [
            { name: "users_pkey", columns: ["id"], isUnique: true, method: "btree" },
          ],
          foreignKeys: [],
          constraints: [{ name: "users_pkey", type: "PRIMARY KEY", definition: "id" }],
        },
      }).success,
    ).toBe(true);

    expect(
      discoverPropertiesResponseSchema.safeParse({
        ok: true,
        properties: {
          name: "users",
          type: "table",
          owner: "dg_test",
          rowCount: 10,
          extra: { hasIndexes: true },
        },
      }).success,
    ).toBe(true);

    expect(
      discoverDdlResponseSchema.safeParse({
        ok: true,
        ddl: 'CREATE TABLE "public"."users" ("id" integer NOT NULL);',
      }).success,
    ).toBe(true);

    expect(
      discoverDatabasesResponseSchema.safeParse({
        ok: true,
        databases: [{ name: "dg_main" }],
      }).success,
    ).toBe(false);

    expect(discoverDdlResponseSchema.safeParse({ ok: true }).success).toBe(false);
  });

  it("validates query execution, pagination metadata, and cancel response schemas", () => {
    const resultPayload = {
      columns: [{ name: "id", dataType: "int4", isPrimaryKey: true }],
      rows: [{ id: 1 }],
      rowCount: 1,
      executionTimeMs: 4.5,
      limit: 500,
      offset: 0,
      hasMore: false,
      truncated: false,
      paginated: true,
    };

    expect(backendQueryResultSchema.safeParse(resultPayload).success).toBe(true);
    expect(
      queryExecuteResponseSchema.safeParse({ ok: true, result: resultPayload }).success,
    ).toBe(true);
    expect(
      paginationMetadataSchema.safeParse({
        limit: 500,
        offset: 0,
        hasMore: true,
        truncated: true,
        paginated: true,
      }).success,
    ).toBe(true);
    expect(
      queryCancelResponseSchema.safeParse({
        ok: true,
        message: "Cancellation signal sent.",
      }).success,
    ).toBe(true);

    expect(
      queryExecuteResponseSchema.safeParse({
        ok: true,
        result: { ...resultPayload, rowCount: -1 },
      }).success,
    ).toBe(false);
  });

  it("validates transaction begin, commit, rollback, and object response schemas", () => {
    expect(
      transactionBeginResponseSchema.safeParse({
        ok: true,
        transactionId: "tx-123",
        status: "active",
      }).success,
    ).toBe(true);

    expect(
      transactionCommitResponseSchema.safeParse({
        ok: true,
        status: "committed",
      }).success,
    ).toBe(true);

    expect(
      transactionRollbackResponseSchema.safeParse({
        ok: true,
        status: "rolled_back",
      }).success,
    ).toBe(true);

    expect(objectsResponseSchema.safeParse({ ok: true }).success).toBe(true);

    expect(
      transactionCommitResponseSchema.safeParse({
        ok: true,
        status: "active",
      }).success,
    ).toBe(false);

    expect(
      transactionBeginResponseSchema.safeParse({
        ok: true,
        status: "active",
      }).success,
    ).toBe(false);
  });
});
