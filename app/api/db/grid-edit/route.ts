import { NextResponse } from "next/server";
import { z } from "zod";
import { quoteMysqlIdent, quotePgIdent } from "@/lib/database/adapters/database-adapter";
import {
  getApiErrorStatus,
  getOrCreateSessionId,
  parseJsonWithLimit,
  sanitizeDbError,
  verifyCsrfOrigin,
} from "@/lib/database/api-security";
import {
  getAdapterForConfig,
  getConnectionConfig,
  getMysqlPool,
  getPgPool,
} from "@/lib/database/connection-manager";
import type { ColumnMetadata, DatabaseEngine } from "@/types/database";

class GridEditError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
    this.name = "GridEditError";
  }
}

const cellValueSchema = z.union([
  z.string(),
  z.number().refine((n) => Number.isFinite(n), "Number must be finite"),
  z.boolean(),
  z.null(),
]);

const gridOperationSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("update"),
    pkValues: z.record(z.string(), cellValueSchema),
    changes: z.record(z.string(), cellValueSchema),
    expectedValues: z.record(z.string(), cellValueSchema).optional(),
  }),
  z.object({
    type: z.literal("insert"),
    values: z.record(z.string(), cellValueSchema),
  }),
  z.object({
    type: z.literal("delete"),
    pkValues: z.record(z.string(), cellValueSchema),
    expectedValues: z.record(z.string(), cellValueSchema).optional(),
  }),
]);

const gridEditRequestSchema = z.object({
  connectionId: z.string().min(1).max(128),
  database: z.string().min(1).max(128),
  schema: z.string().min(1).max(128),
  table: z.string().min(1).max(128),
  operations: z.array(gridOperationSchema).min(1).max(500),
});

function assertKnownColumns(
  record: Record<string, unknown>,
  label: string,
  columnMap: Map<string, ColumnMetadata>,
): void {
  const invalid = Object.keys(record).filter((name) => !columnMap.has(name));
  if (invalid.length > 0) {
    throw new GridEditError(
      `Invalid column(s) in ${label}: ${invalid.map((c) => `"${c}"`).join(", ")}. Known columns: ${Array.from(
        columnMap.keys(),
      )
        .map((c) => `"${c}"`)
        .join(", ")}.`,
    );
  }
}

function assertPkValues(
  pkValues: Record<string, unknown>,
  pkCols: string[],
  operationLabel: string,
  columnMap: Map<string, ColumnMetadata>,
): void {
  assertKnownColumns(pkValues, `${operationLabel} primary key`, columnMap);
  const nonPk = Object.keys(pkValues).filter((c) => !pkCols.includes(c));
  if (nonPk.length > 0) {
    throw new GridEditError(
      `${operationLabel} primary key values contain non-primary-key column(s): ${nonPk.map((c) => `"${c}"`).join(", ")}.`,
    );
  }
  for (const pk of pkCols) {
    if (!(pk in pkValues)) {
      throw new GridEditError(
        `${operationLabel} is missing primary key value for "${pk}".`,
      );
    }
    if (pkValues[pk] === null) {
      throw new GridEditError(
        `${operationLabel} primary key value for "${pk}" cannot be NULL.`,
      );
    }
  }
}

function coerceCellValue(
  value: unknown,
  column: ColumnMetadata,
  engine: DatabaseEngine,
): unknown {
  if (value === null || value === undefined) return value;
  const type = column.dataType.toLowerCase();

  if (engine === "postgresql") {
    if (typeof value === "string") {
      if (type === "date" && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
        return value.slice(0, 10);
      }
      if (type === "timestamp" && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
        return value
          .slice(0, 23)
          .replace("T", " ")
          .replace(/\.000$/, "");
      }
    }
    if (type === "bytea") {
      if (typeof value === "string") {
        if (value.startsWith("0x") || value.startsWith("\\x")) {
          return Buffer.from(value.slice(2), "hex");
        }
        return Buffer.from(value, "utf8");
      }
      return value;
    }
    if ((type === "json" || type === "jsonb") && typeof value !== "string") {
      return JSON.stringify(value);
    }
    return value;
  }

  if (type.includes("binary") || type.includes("blob")) {
    if (typeof value === "string") {
      if (value.startsWith("0x") || value.startsWith("\\x")) {
        return Buffer.from(value.slice(2), "hex");
      }
      return Buffer.from(value, "utf8");
    }
    return value;
  }

  if (typeof value === "boolean" && /tinyint|bit|bool/.test(type)) {
    return value ? 1 : 0;
  }

  if (
    typeof value === "string" &&
    /^date|datetime|timestamp/.test(type) &&
    /^\d{4}-\d{2}-\d{2}T/.test(value)
  ) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      if (type === "date") return parsed.toISOString().slice(0, 10);
      const iso = parsed.toISOString();
      const hasFraction = !iso.endsWith(".000Z");
      return hasFraction
        ? iso.slice(0, 23).replace("T", " ")
        : iso.slice(0, 19).replace("T", " ");
    }
  }

  return value;
}

interface BuiltOperation {
  type: "insert" | "update" | "delete";
  sql: string;
  params: unknown[];
}

function buildPgOperation(
  tableRef: string,
  op:
    | { type: "insert"; values: Record<string, unknown> }
    | {
        type: "update";
        pkValues: Record<string, unknown>;
        changes: Record<string, unknown>;
        expectedValues?: Record<string, unknown>;
      }
    | {
        type: "delete";
        pkValues: Record<string, unknown>;
        expectedValues?: Record<string, unknown>;
      },
  pkCols: string[],
  columnMap: Map<string, ColumnMetadata>,
): BuiltOperation {
  if (op.type === "insert") {
    const cols = Object.keys(op.values);
    const params = cols.map((c) =>
      coerceCellValue(op.values[c], columnMap.get(c)!, "postgresql"),
    );
    const placeholders = cols.map((_, i) => `$${i + 1}`).join(", ");
    return {
      type: "insert",
      sql: `INSERT INTO ${tableRef} (${cols.map(quotePgIdent).join(", ")}) VALUES (${placeholders});`,
      params,
    };
  }

  if (op.type === "update") {
    const params: unknown[] = [];
    const setClause = Object.keys(op.changes)
      .map((col) => {
        params.push(coerceCellValue(op.changes[col], columnMap.get(col)!, "postgresql"));
        return `${quotePgIdent(col)} = $${params.length}`;
      })
      .join(", ");
    const conditions: string[] = [];
    for (const pk of pkCols) {
      params.push(coerceCellValue(op.pkValues[pk], columnMap.get(pk)!, "postgresql"));
      conditions.push(`${quotePgIdent(pk)} = $${params.length}`);
    }
    if (op.expectedValues) {
      for (const [col, value] of Object.entries(op.expectedValues)) {
        params.push(coerceCellValue(value, columnMap.get(col)!, "postgresql"));
        conditions.push(`${quotePgIdent(col)} IS NOT DISTINCT FROM $${params.length}`);
      }
    }
    return {
      type: "update",
      sql: `UPDATE ${tableRef} SET ${setClause} WHERE ${conditions.join(" AND ")};`,
      params,
    };
  }

  const params: unknown[] = [];
  const conditions: string[] = [];
  for (const pk of pkCols) {
    params.push(coerceCellValue(op.pkValues[pk], columnMap.get(pk)!, "postgresql"));
    conditions.push(`${quotePgIdent(pk)} = $${params.length}`);
  }
  if (op.expectedValues) {
    for (const [col, value] of Object.entries(op.expectedValues)) {
      params.push(coerceCellValue(value, columnMap.get(col)!, "postgresql"));
      conditions.push(`${quotePgIdent(col)} IS NOT DISTINCT FROM $${params.length}`);
    }
  }

  return {
    type: "delete",
    sql: `DELETE FROM ${tableRef} WHERE ${conditions.join(" AND ")};`,
    params,
  };
}

function mysqlPlaceholder(
  column: ColumnMetadata | undefined,
  engine: DatabaseEngine,
): string {
  if (engine === "mysql" && column?.dataType.toLowerCase() === "json") {
    return "CAST(? AS JSON)";
  }
  return "?";
}

function buildMysqlOperation(
  tableRef: string,
  op:
    | { type: "insert"; values: Record<string, unknown> }
    | {
        type: "update";
        pkValues: Record<string, unknown>;
        changes: Record<string, unknown>;
        expectedValues?: Record<string, unknown>;
      }
    | {
        type: "delete";
        pkValues: Record<string, unknown>;
        expectedValues?: Record<string, unknown>;
      },
  pkCols: string[],
  columnMap: Map<string, ColumnMetadata>,
  engine: DatabaseEngine,
): BuiltOperation {
  if (op.type === "insert") {
    const cols = Object.keys(op.values);
    const params = cols.map((c) =>
      coerceCellValue(op.values[c], columnMap.get(c)!, engine),
    );
    const placeholders = cols
      .map((c) => mysqlPlaceholder(columnMap.get(c), engine))
      .join(", ");
    return {
      type: "insert",
      sql: `INSERT INTO ${tableRef} (${cols.map(quoteMysqlIdent).join(", ")}) VALUES (${placeholders});`,
      params,
    };
  }

  if (op.type === "update") {
    const params: unknown[] = [];
    const setClause = Object.keys(op.changes)
      .map((col) => {
        params.push(coerceCellValue(op.changes[col], columnMap.get(col)!, engine));
        return `${quoteMysqlIdent(col)} = ${mysqlPlaceholder(columnMap.get(col), engine)}`;
      })
      .join(", ");
    const conditions: string[] = [];
    for (const pk of pkCols) {
      params.push(coerceCellValue(op.pkValues[pk], columnMap.get(pk)!, engine));
      conditions.push(
        `${quoteMysqlIdent(pk)} = ${mysqlPlaceholder(columnMap.get(pk), engine)}`,
      );
    }
    if (op.expectedValues) {
      for (const [col, value] of Object.entries(op.expectedValues)) {
        params.push(coerceCellValue(value, columnMap.get(col)!, engine));
        conditions.push(
          `${quoteMysqlIdent(col)} <=> ${mysqlPlaceholder(columnMap.get(col), engine)}`,
        );
      }
    }
    return {
      type: "update",
      sql: `UPDATE ${tableRef} SET ${setClause} WHERE ${conditions.join(" AND ")};`,
      params,
    };
  }

  const params: unknown[] = [];
  const conditions: string[] = [];
  for (const pk of pkCols) {
    params.push(coerceCellValue(op.pkValues[pk], columnMap.get(pk)!, engine));
    conditions.push(
      `${quoteMysqlIdent(pk)} = ${mysqlPlaceholder(columnMap.get(pk), engine)}`,
    );
  }
  if (op.expectedValues) {
    for (const [col, value] of Object.entries(op.expectedValues)) {
      params.push(coerceCellValue(value, columnMap.get(col)!, engine));
      conditions.push(
        `${quoteMysqlIdent(col)} <=> ${mysqlPlaceholder(columnMap.get(col), engine)}`,
      );
    }
  }

  return {
    type: "delete",
    sql: `DELETE FROM ${tableRef} WHERE ${conditions.join(" AND ")};`,
    params,
  };
}

function validateOperation(
  op: z.infer<typeof gridOperationSchema>,
  index: number,
  pkCols: string[],
  columnMap: Map<string, ColumnMetadata>,
): void {
  const label = `Operation ${index + 1} (${op.type})`;
  if (op.type === "update") {
    assertKnownColumns(op.changes, `${label} changes`, columnMap);
    if (Object.keys(op.changes).length === 0) {
      throw new GridEditError(`${label} has no column changes.`);
    }
    assertPkValues(op.pkValues, pkCols, label, columnMap);
    if (op.expectedValues) {
      assertKnownColumns(op.expectedValues, `${label} expected values`, columnMap);
    }
  } else if (op.type === "delete") {
    assertPkValues(op.pkValues, pkCols, label, columnMap);
    if (op.expectedValues) {
      assertKnownColumns(op.expectedValues, `${label} expected values`, columnMap);
    }
  } else {
    assertKnownColumns(op.values, `${label} values`, columnMap);
    if (Object.keys(op.values).length === 0) {
      throw new GridEditError(`${label} has no values to insert.`);
    }
  }
}

export async function POST(request: Request) {
  try {
    verifyCsrfOrigin(request);
    const { sessionId } = await getOrCreateSessionId();
    const raw = await parseJsonWithLimit(request);
    const body = gridEditRequestSchema.parse(raw);

    const config = getConnectionConfig(body.connectionId, sessionId);
    if (!config) {
      return NextResponse.json(
        { ok: false, error: "Connection is not active on backend." },
        { status: 404 },
      );
    }

    if (
      config.engine !== "postgresql" &&
      config.engine !== "mysql" &&
      config.engine !== "mariadb"
    ) {
      throw new GridEditError(
        `Grid editing is not supported for engine "${config.engine}".`,
      );
    }

    const adapter = getAdapterForConfig(config);
    const columns = await adapter.getColumns(body.database, body.schema, body.table);
    if (columns.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Table "${body.schema}.${body.table}" not found or has no columns.`,
        },
        { status: 404 },
      );
    }

    const columnMap = new Map(columns.map((c) => [c.name, c]));
    const pkCols = columns.filter((c) => c.isPrimaryKey).map((c) => c.name);

    const needsPk = body.operations.some(
      (op) => op.type === "update" || op.type === "delete",
    );
    if (needsPk && pkCols.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Table "${body.schema}.${body.table}" has no primary key. Updates and deletes require a primary key.`,
        },
        { status: 400 },
      );
    }

    // Validate and build every statement before opening a transaction so an
    // invalid batch never executes any partial SQL. Values are parameterized.
    const results: Array<{ index: number; type: string; affectedRows: number }> = [];
    let affectedRowsTotal = 0;
    let tableRef = "";
    const built: BuiltOperation[] = [];

    if (config.engine === "postgresql") {
      tableRef = `${quotePgIdent(body.schema)}.${quotePgIdent(body.table)}`;
      for (let i = 0; i < body.operations.length; i++) {
        const op = body.operations[i];
        validateOperation(op, i, pkCols, columnMap);
        built.push(buildPgOperation(tableRef, op, pkCols, columnMap));
      }

      const pool = getPgPool(config, body.database);
      const client = await pool.connect();
      let destroyClient = false;
      try {
        await client.query("BEGIN;");
        for (let i = 0; i < built.length; i++) {
          const operation = built[i];
          const res = await client.query(operation.sql, operation.params);
          const affected = res.rowCount ?? 0;
          if (operation.type === "update" || operation.type === "delete") {
            if (affected === 0) {
              throw new GridEditError(
                `Row is stale or was modified/deleted by another session (${operation.type} matched 0 rows). Batch rolled back.`,
                409,
              );
            }
            if (affected !== 1) {
              throw new GridEditError(
                `Expected ${operation.type} to affect exactly 1 row but it affected ${affected} rows. Batch rolled back.`,
              );
            }
          } else if (affected !== 1) {
            throw new GridEditError(
              `Expected insert to affect exactly 1 row but it affected ${affected} rows. Batch rolled back.`,
            );
          }
          results.push({ index: i, type: operation.type, affectedRows: affected });
          affectedRowsTotal += affected;
        }
        await client.query("COMMIT;");
      } catch (err) {
        destroyClient = true;
        await client.query("ROLLBACK;").catch(() => {});
        throw err;
      } finally {
        client.release(destroyClient ? true : undefined);
      }
    } else {
      tableRef = `${quoteMysqlIdent(body.schema)}.${quoteMysqlIdent(body.table)}`;
      for (let i = 0; i < body.operations.length; i++) {
        const op = body.operations[i];
        validateOperation(op, i, pkCols, columnMap);
        built.push(buildMysqlOperation(tableRef, op, pkCols, columnMap, config.engine));
      }

      const pool = getMysqlPool(config, body.database);
      const conn = await pool.getConnection();
      let destroyConn = false;
      try {
        await conn.beginTransaction();
        for (let i = 0; i < built.length; i++) {
          const operation = built[i];
          const [raw] = await conn.query(operation.sql, operation.params);
          const header = raw as { affectedRows?: number; changedRows?: number };
          const affected = Number(header.affectedRows ?? 0);
          if (operation.type === "update" || operation.type === "delete") {
            if (affected === 0) {
              throw new GridEditError(
                `Row is stale or was modified/deleted by another session (${operation.type} matched 0 rows). Batch rolled back.`,
                409,
              );
            }
            if (affected !== 1) {
              throw new GridEditError(
                `Expected ${operation.type} to affect exactly 1 row but it affected ${affected} rows. Batch rolled back.`,
              );
            }
          } else if (affected !== 1) {
            throw new GridEditError(
              `Expected insert to affect exactly 1 row but it affected ${affected} rows. Batch rolled back.`,
            );
          }
          results.push({ index: i, type: operation.type, affectedRows: affected });
          affectedRowsTotal += affected;
        }
        await conn.commit();
      } catch (err) {
        destroyConn = true;
        await conn.rollback().catch(() => {});
        throw err;
      } finally {
        if (destroyConn) conn.destroy();
        else conn.release();
      }
    }

    return NextResponse.json({
      ok: true,
      appliedCount: results.length,
      affectedRows: affectedRowsTotal,
      results,
    });
  } catch (error) {
    const status =
      error instanceof GridEditError ? error.status : getApiErrorStatus(error);
    return NextResponse.json({ ok: false, error: sanitizeDbError(error) }, { status });
  }
}
