import {
  API_ERROR_HTTP_STATUS,
  type ApiResponse,
  apiErrorResponseSchema,
  apiOkBaseSchema,
  cancelQueryRequestSchema,
  connectionActionSchema,
  discoverRequestSchema,
  GRID_EDIT_MAX_OPERATIONS,
  gridEditRequestSchema,
  gridEditResponseSchema,
  objectsRequestSchema,
  paginationRequestSchema,
  queryRequestSchema,
  transactionRequestSchema,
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
});
