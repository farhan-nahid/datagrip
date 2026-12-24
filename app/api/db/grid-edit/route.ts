import { NextResponse } from "next/server"
import { z } from "zod"
import {
  getOrCreateSessionId,
  parseJsonWithLimit,
  sanitizeDbError,
  verifyCsrfOrigin,
} from "@/lib/database/api-security"
import {
  quoteMysqlIdent,
  quotePgIdent,
} from "@/lib/database/adapters/database-adapter"
import {
  getAdapterForConfig,
  getConnectionConfig,
  getMysqlPool,
  getPgPool,
} from "@/lib/database/connection-manager"

const cellValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()])

const gridOperationSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("update"),
    pkValues: z.record(z.string(), cellValueSchema),
    changes: z.record(z.string(), cellValueSchema),
  }),
  z.object({
    type: z.literal("insert"),
    values: z.record(z.string(), cellValueSchema),
  }),
  z.object({
    type: z.literal("delete"),
    pkValues: z.record(z.string(), cellValueSchema),
  }),
])

const gridEditRequestSchema = z.object({
  connectionId: z.string().min(1).max(128),
  database: z.string().min(1).max(128),
  schema: z.string().min(1).max(128),
  table: z.string().min(1).max(128),
  operations: z.array(gridOperationSchema).min(1).max(500),
})

export async function POST(request: Request) {
  try {
    verifyCsrfOrigin(request)
    const { sessionId } = await getOrCreateSessionId()
    const raw = await parseJsonWithLimit(request)
    const body = gridEditRequestSchema.parse(raw)

    const config = getConnectionConfig(body.connectionId, sessionId)
    if (!config) {
      return NextResponse.json(
        { ok: false, error: "Connection is not active on backend." },
        { status: 404 }
      )
    }

    const adapter = getAdapterForConfig(config)
    const columns = await adapter.getColumns(body.database, body.schema, body.table)
    if (columns.length === 0) {
      return NextResponse.json(
        { ok: false, error: `Table "${body.schema}.${body.table}" not found or has no columns.` },
        { status: 404 }
      )
    }

    const validColNames = new Set(columns.map((c) => c.name))
    const pkCols = columns.filter((c) => c.isPrimaryKey).map((c) => c.name)

    const needsPk = body.operations.some((op) => op.type === "update" || op.type === "delete")
    if (needsPk && pkCols.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Table "${body.schema}.${body.table}" has no primary key. Updates and deletes require a primary key.`,
        },
        { status: 400 }
      )
    }

    let appliedCount = 0

    if (config.engine === "postgresql") {
      const pool = getPgPool(config, body.database)
      const client = await pool.connect()
      try {
        await client.query("BEGIN;")
        const tableRef = `${quotePgIdent(body.schema)}.${quotePgIdent(body.table)}`

        for (const op of body.operations) {
          if (op.type === "update") {
            const setCols = Object.keys(op.changes).filter((c) => validColNames.has(c))
            if (setCols.length === 0) continue

            const params: unknown[] = []
            const setClause = setCols
              .map((col) => {
                params.push(op.changes[col])
                return `${quotePgIdent(col)} = $${params.length}`
              })
              .join(", ")

            const whereClause = pkCols
              .map((pk) => {
                if (!(pk in op.pkValues)) {
                  throw new Error(`Missing primary key value for "${pk}".`)
                }
                params.push(op.pkValues[pk])
                return `${quotePgIdent(pk)} = $${params.length}`
              })
              .join(" AND ")

            await client.query(`UPDATE ${tableRef} SET ${setClause} WHERE ${whereClause};`, params)
            appliedCount++
          } else if (op.type === "insert") {
            const cols = Object.keys(op.values).filter(
              (c) => validColNames.has(c) && op.values[c] !== undefined
            )
            if (cols.length === 0) continue
            const params = cols.map((c) => op.values[c])
            const colList = cols.map(quotePgIdent).join(", ")
            const placeholders = cols.map((_, i) => `$${i + 1}`).join(", ")
            await client.query(
              `INSERT INTO ${tableRef} (${colList}) VALUES (${placeholders});`,
              params
            )
            appliedCount++
          } else if (op.type === "delete") {
            const params: unknown[] = []
            const whereClause = pkCols
              .map((pk) => {
                if (!(pk in op.pkValues)) {
                  throw new Error(`Missing primary key value for "${pk}".`)
                }
                params.push(op.pkValues[pk])
                return `${quotePgIdent(pk)} = $${params.length}`
              })
              .join(" AND ")
            await client.query(`DELETE FROM ${tableRef} WHERE ${whereClause};`, params)
            appliedCount++
          }
        }

        await client.query("COMMIT;")
      } catch (err) {
        await client.query("ROLLBACK;").catch(() => {})
        throw err
      } finally {
        client.release()
      }
    } else if (config.engine === "mysql" || config.engine === "mariadb") {
      const pool = getMysqlPool(config, body.database)
      const conn = await pool.getConnection()
      try {
        await conn.beginTransaction()
        const tableRef = `${quoteMysqlIdent(body.schema)}.${quoteMysqlIdent(body.table)}`

        for (const op of body.operations) {
          if (op.type === "update") {
            const setCols = Object.keys(op.changes).filter((c) => validColNames.has(c))
            if (setCols.length === 0) continue
            const params: unknown[] = []
            const setClause = setCols
              .map((col) => {
                params.push(op.changes[col])
                return `${quoteMysqlIdent(col)} = ?`
              })
              .join(", ")
            const whereClause = pkCols
              .map((pk) => {
                params.push(op.pkValues[pk])
                return `${quoteMysqlIdent(pk)} = ?`
              })
              .join(" AND ")
            await conn.query(`UPDATE ${tableRef} SET ${setClause} WHERE ${whereClause};`, params)
            appliedCount++
          } else if (op.type === "insert") {
            const cols = Object.keys(op.values).filter(
              (c) => validColNames.has(c) && op.values[c] !== undefined
            )
            if (cols.length === 0) continue
            const params = cols.map((c) => op.values[c])
            const colList = cols.map(quoteMysqlIdent).join(", ")
            const placeholders = cols.map(() => "?").join(", ")
            await conn.query(
              `INSERT INTO ${tableRef} (${colList}) VALUES (${placeholders});`,
              params
            )
            appliedCount++
          } else if (op.type === "delete") {
            const params: unknown[] = []
            const whereClause = pkCols
              .map((pk) => {
                params.push(op.pkValues[pk])
                return `${quoteMysqlIdent(pk)} = ?`
              })
              .join(" AND ")
            await conn.query(`DELETE FROM ${tableRef} WHERE ${whereClause};`, params)
            appliedCount++
          }
        }

        await conn.commit()
      } catch (err) {
        await conn.rollback().catch(() => {})
        throw err
      } finally {
        conn.release()
      }
    }

    return NextResponse.json({ ok: true, appliedCount })
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: sanitizeDbError(error) },
      { status: 400 }
    )
  }
}
