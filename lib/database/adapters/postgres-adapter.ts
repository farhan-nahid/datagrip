import {
  type BackendQueryResult,
  type CreateObjectInput,
  type DatabaseAdapter,
  type DatabaseInfo,
  type DatabaseObjectRef,
  type DropObjectInput,
  type ObjectProperties,
  quotePgIdent,
  type RenameObjectInput,
  type SchemaInfo,
  type SchemaObjectsInfo,
  type ServerConnectionConfig,
  type TableInfo,
} from "@/lib/database/adapters/database-adapter";
import { closePoolsForDatabase, getPgPool } from "@/lib/database/connection-manager";
import type {
  CellValue,
  ColumnMetadata,
  ConstraintMetadata,
  ForeignKeyMetadata,
  IndexMetadata,
  RowRecord,
} from "@/types/database";

function toCellValue(val: unknown): CellValue {
  if (val === null || val === undefined) return null;
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean")
    return val;
  if (typeof val === "bigint") return val.toString();
  if (Buffer.isBuffer(val)) return `0x${val.toString("hex")}`;
  if (val instanceof Uint8Array) return `0x${Buffer.from(val).toString("hex")}`;
  if (val instanceof Date) return val.toISOString();
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

export class PostgresAdapter implements DatabaseAdapter {
  constructor(private readonly config: ServerConnectionConfig) {}

  private pool(database?: string) {
    return getPgPool(this.config, database || this.config.database || "postgres");
  }

  async testConnection(): Promise<{ ok: boolean; version: string; latencyMs: number }> {
    const start = performance.now();
    const res = await this.pool().query<{ version: string }>(
      "SELECT version() AS version",
    );
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    const raw = res.rows[0]?.version ?? "PostgreSQL";
    const shortVersion = raw.split(" on ")[0] || "PostgreSQL";
    return { ok: true, version: shortVersion, latencyMs };
  }

  async discoverDatabases(includeTemplates = false): Promise<DatabaseInfo[]> {
    const res = await this.pool().query<{
      datname: string;
      owner: string;
      datallowconn: boolean;
      encoding: string;
      datistemplate: boolean;
      size_bytes: string;
    }>(
      `SELECT
        datname,
        pg_get_userbyid(datdba) AS owner,
        datallowconn,
        pg_encoding_to_char(encoding) AS encoding,
        datistemplate,
        CASE WHEN has_database_privilege(datname, 'CONNECT') AND datallowconn
          THEN pg_database_size(datname)::text
          ELSE '0'
        END AS size_bytes
      FROM pg_database
      WHERE ($1::boolean OR datistemplate = false)
        AND (has_database_privilege(datname, 'CONNECT') OR datallowconn = false)
      ORDER BY datname;`,
      [includeTemplates],
    );

    return res.rows.map((r) => ({
      name: r.datname,
      owner: r.owner,
      encoding: r.encoding,
      allowConnect: r.datallowconn,
      isTemplate: r.datistemplate,
      sizeBytes: Number(r.size_bytes) || 0,
    }));
  }

  async getSchemas(database: string): Promise<SchemaInfo[]> {
    const res = await this.pool(database).query<{
      schema_name: string;
      owner: string;
    }>(
      `SELECT
        n.nspname AS schema_name,
        pg_get_userbyid(n.nspowner) AS owner
      FROM pg_namespace n
      WHERE n.nspname NOT LIKE 'pg_temp_%'
        AND n.nspname NOT LIKE 'pg_toast_temp_%'
        AND n.nspname <> 'pg_toast'
      ORDER BY
        CASE WHEN n.nspname = 'public' THEN 0
             WHEN n.nspname IN ('pg_catalog', 'information_schema') THEN 2
             ELSE 1
        END,
        n.nspname;`,
    );

    return res.rows.map((r) => ({
      name: r.schema_name,
      owner: r.owner,
      isSystem: r.schema_name === "pg_catalog" || r.schema_name === "information_schema",
    }));
  }

  async getTables(database: string, schema: string): Promise<TableInfo[]> {
    const res = await this.pool(database).query<{
      table_name: string;
      row_count: string;
      size_bytes: string;
    }>(
      `SELECT
        c.relname AS table_name,
        GREATEST(c.reltuples::bigint, 0)::text AS row_count,
        pg_total_relation_size(c.oid)::text AS size_bytes
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1
        AND c.relkind IN ('r', 'p')
      ORDER BY c.relname;`,
      [schema],
    );

    return res.rows.map((r) => ({
      name: r.table_name,
      rowCount: Number(r.row_count) || 0,
      sizeBytes: Number(r.size_bytes) || 0,
    }));
  }

  async getSchemaObjects(database: string, schema: string): Promise<SchemaObjectsInfo> {
    const pool = this.pool(database);

    const [tables, viewsRes, routinesRes, seqRes, typesRes] = await Promise.all([
      this.getTables(database, schema),
      pool.query<{ viewname: string; definition: string }>(
        `SELECT viewname, definition
         FROM pg_views
         WHERE schemaname = $1
         ORDER BY viewname;`,
        [schema],
      ),
      pool.query<{
        proname: string;
        prokind: string;
        return_type: string;
        args: string;
        lang: string;
        prosrc: string;
      }>(
        `SELECT
          p.proname,
          p.prokind::text,
          pg_get_function_result(p.oid) AS return_type,
          pg_get_function_arguments(p.oid) AS args,
          l.lanname AS lang,
          p.prosrc
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        JOIN pg_language l ON l.oid = p.prolang
        WHERE n.nspname = $1
          AND p.prokind IN ('f', 'p')
        ORDER BY p.proname;`,
        [schema],
      ),
      pool.query<{
        sequence_name: string;
        increment: string;
        minimum_value: string;
        maximum_value: string;
      }>(
        `SELECT sequence_name, increment, minimum_value, maximum_value
         FROM information_schema.sequences
         WHERE sequence_schema = $1
         ORDER BY sequence_name;`,
        [schema],
      ),
      pool.query<{ typname: string; typtype: string }>(
        `SELECT t.typname, t.typtype::text
         FROM pg_type t
         JOIN pg_namespace n ON n.oid = t.typnamespace
         WHERE n.nspname = $1
           AND t.typtype IN ('e', 'd')
         ORDER BY t.typname;`,
        [schema],
      ),
    ]);

    const functions = routinesRes.rows
      .filter((r) => r.prokind === "f")
      .map((r, i) => ({
        id: `fn-${schema}-${r.proname}-${i}`,
        name: r.proname,
        kind: "function" as const,
        returnType: r.return_type || "void",
        parameters: r.args || "",
        language: r.lang,
        definition: `CREATE OR REPLACE FUNCTION ${quotePgIdent(schema)}.${quotePgIdent(r.proname)}(${r.args || ""})\nRETURNS ${r.return_type || "void"}\nLANGUAGE ${r.lang}\nAS $$\n${r.prosrc}\n$$;`,
      }));

    const procedures = routinesRes.rows
      .filter((r) => r.prokind === "p")
      .map((r, i) => ({
        id: `sp-${schema}-${r.proname}-${i}`,
        name: r.proname,
        kind: "procedure" as const,
        returnType: "void",
        parameters: r.args || "",
        language: r.lang,
        definition: `CREATE OR REPLACE PROCEDURE ${quotePgIdent(schema)}.${quotePgIdent(r.proname)}(${r.args || ""})\nLANGUAGE ${r.lang}\nAS $$\n${r.prosrc}\n$$;`,
      }));

    return {
      tables,
      views: viewsRes.rows.map((v) => ({
        id: `view-${schema}-${v.viewname}`,
        name: v.viewname,
        columns: [],
        definition: `CREATE OR REPLACE VIEW ${quotePgIdent(schema)}.${quotePgIdent(v.viewname)} AS\n${v.definition}`,
      })),
      functions,
      procedures,
      sequences: seqRes.rows.map((s) => ({
        id: `seq-${schema}-${s.sequence_name}`,
        name: s.sequence_name,
        currentValue: 1,
        increment: Number(s.increment) || 1,
        minValue: Number(s.minimum_value) || 1,
        maxValue: Number(s.maximum_value) || 2147483647,
      })),
      types: typesRes.rows.map((t) => ({
        id: `type-${schema}-${t.typname}`,
        name: t.typname,
        kind: t.typtype === "e" ? "enum" : "domain",
        definition: `-- ${t.typtype === "e" ? "ENUM" : "DOMAIN"} ${schema}.${t.typname}`,
      })),
    };
  }

  async getColumns(
    database: string,
    schema: string,
    table: string,
  ): Promise<ColumnMetadata[]> {
    const res = await this.pool(database).query<{
      column_name: string;
      udt_name: string;
      is_nullable: string;
      column_default: string | null;
      is_pk: boolean;
      is_fk: boolean;
      ref_table: string | null;
      ref_column: string | null;
    }>(
      `SELECT
        c.column_name,
        c.udt_name,
        c.is_nullable,
        c.column_default,
        EXISTS (
          SELECT 1
          FROM information_schema.table_constraints tc
          JOIN information_schema.key_column_usage kcu
            ON tc.constraint_name = kcu.constraint_name
           AND tc.table_schema = kcu.table_schema
          WHERE tc.constraint_type = 'PRIMARY KEY'
            AND tc.table_schema = c.table_schema
            AND tc.table_name = c.table_name
            AND kcu.column_name = c.column_name
        ) AS is_pk,
        EXISTS (
          SELECT 1
          FROM information_schema.table_constraints tc
          JOIN information_schema.key_column_usage kcu
            ON tc.constraint_name = kcu.constraint_name
           AND tc.table_schema = kcu.table_schema
          WHERE tc.constraint_type = 'FOREIGN KEY'
            AND tc.table_schema = c.table_schema
            AND tc.table_name = c.table_name
            AND kcu.column_name = c.column_name
        ) AS is_fk,
        NULL::text AS ref_table,
        NULL::text AS ref_column
      FROM information_schema.columns c
      WHERE c.table_schema = $1
        AND c.table_name = $2
      ORDER BY c.ordinal_position;`,
      [schema, table],
    );

    return res.rows.map((r) => ({
      name: r.column_name,
      dataType: r.udt_name,
      nullable: r.is_nullable === "YES",
      defaultValue: r.column_default ?? undefined,
      isPrimaryKey: r.is_pk,
      isForeignKey: r.is_fk,
    }));
  }

  async getTableDetails(
    database: string,
    schema: string,
    table: string,
  ): Promise<{
    columns: ColumnMetadata[];
    indexes: IndexMetadata[];
    foreignKeys: ForeignKeyMetadata[];
    constraints: ConstraintMetadata[];
  }> {
    const pool = this.pool(database);
    const [columns, idxRes, conRes] = await Promise.all([
      this.getColumns(database, schema, table),
      pool.query<{ indexname: string; indexdef: string }>(
        `SELECT indexname, indexdef
         FROM pg_indexes
         WHERE schemaname = $1 AND tablename = $2
         ORDER BY indexname;`,
        [schema, table],
      ),
      pool.query<{ conname: string; contype: string; def: string }>(
        `SELECT con.conname, con.contype::text, pg_get_constraintdef(con.oid) AS def
         FROM pg_constraint con
         JOIN pg_class rel ON rel.oid = con.conrelid
         JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
         WHERE nsp.nspname = $1 AND rel.relname = $2
         ORDER BY con.conname;`,
        [schema, table],
      ),
    ]);

    const indexes: IndexMetadata[] = idxRes.rows.map((r) => ({
      name: r.indexname,
      columns: [],
      isUnique: r.indexdef.toUpperCase().includes("UNIQUE INDEX"),
      method: r.indexdef.toLowerCase().includes("using gin")
        ? "gin"
        : r.indexdef.toLowerCase().includes("using gist")
          ? "gist"
          : r.indexdef.toLowerCase().includes("using hash")
            ? "hash"
            : "btree",
    }));

    const constraints: ConstraintMetadata[] = conRes.rows.map((r) => ({
      name: r.conname,
      type:
        r.contype === "p"
          ? "PRIMARY KEY"
          : r.contype === "f"
            ? "FOREIGN KEY"
            : r.contype === "u"
              ? "UNIQUE"
              : "CHECK",
      definition: r.def,
    }));

    return { columns, indexes, foreignKeys: [], constraints };
  }

  async executeQuery(
    database: string,
    sql: string,
    schema?: string,
  ): Promise<BackendQueryResult> {
    const pool = this.pool(database);
    const client = await pool.connect();
    const start = performance.now();
    let destroyClient = false;
    let originalSearchPath: string | null = null;
    try {
      if (schema) {
        const state = await client.query<{ search_path: string }>(
          "SELECT current_setting('search_path') AS search_path",
        );
        originalSearchPath = state.rows[0]?.search_path ?? '"$user", public';
        await client.query("SELECT set_config('search_path', $1, false)", [
          `${quotePgIdent(schema)}, public`,
        ]);
      }
      const res = await client.query(sql);
      const executionTimeMs = Math.max(1, Math.round(performance.now() - start));

      const columns = (res.fields ?? []).map((f) => ({
        name: f.name,
        dataType: String(f.dataTypeID),
      }));
      const rows: RowRecord[] = (res.rows ?? []).map((row) => {
        const mapped: RowRecord = {};
        for (const [k, v] of Object.entries(row)) {
          mapped[k] = toCellValue(v);
        }
        return mapped;
      });

      return {
        columns,
        rows,
        rowCount: rows.length,
        affectedRows: res.rowCount ?? undefined,
        executionTimeMs,
        statusMessage:
          rows.length === 0 && res.command
            ? `${res.command} completed (${res.rowCount ?? 0} rows affected)`
            : undefined,
      };
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (
        code &&
        [
          "57P01",
          "57P02",
          "57P03",
          "08000",
          "08003",
          "08006",
          "ECONNRESET",
          "EPIPE",
        ].includes(code)
      ) {
        destroyClient = true;
      }
      throw error;
    } finally {
      if (originalSearchPath !== null && !destroyClient) {
        try {
          await client.query("SELECT set_config('search_path', $1, false)", [
            originalSearchPath,
          ]);
        } catch {
          destroyClient = true;
        }
      }
      client.release(destroyClient ? true : undefined);
    }
  }

  async createObject(input: CreateObjectInput): Promise<void> {
    if (input.kind === "database") {
      await this.pool().query(`CREATE DATABASE ${quotePgIdent(input.name)};`);
      return;
    }
    if (input.kind === "schema") {
      await this.pool(input.database).query(`CREATE SCHEMA ${quotePgIdent(input.name)};`);
      return;
    }
    if (input.kind === "table") {
      const cols =
        input.columns && input.columns.length > 0
          ? input.columns
              .map(
                (c) =>
                  `${quotePgIdent(c.name)} ${c.type}${c.primaryKey ? " PRIMARY KEY" : ""}${
                    !c.nullable && !c.primaryKey ? " NOT NULL" : ""
                  }`,
              )
              .join(",\n  ")
          : `id serial PRIMARY KEY,\n  created_at timestamptz NOT NULL DEFAULT now()`;
      await this.pool(input.database).query(
        `CREATE TABLE ${quotePgIdent(input.schema)}.${quotePgIdent(input.name)} (\n  ${cols}\n);`,
      );
    }
  }

  async renameObject(input: RenameObjectInput): Promise<void> {
    if (input.kind === "database") {
      await this.pool().query(
        `ALTER DATABASE ${quotePgIdent(input.oldName)} RENAME TO ${quotePgIdent(input.newName)};`,
      );
      return;
    }
    if (input.kind === "schema") {
      await this.pool(input.database).query(
        `ALTER SCHEMA ${quotePgIdent(input.oldName)} RENAME TO ${quotePgIdent(input.newName)};`,
      );
      return;
    }
    if (input.kind === "table" && input.schema) {
      await this.pool(input.database).query(
        `ALTER TABLE ${quotePgIdent(input.schema)}.${quotePgIdent(input.oldName)} RENAME TO ${quotePgIdent(input.newName)};`,
      );
      return;
    }
    if (input.kind === "column" && input.schema && input.table) {
      await this.pool(input.database).query(
        `ALTER TABLE ${quotePgIdent(input.schema)}.${quotePgIdent(input.table)} RENAME COLUMN ${quotePgIdent(input.oldName)} TO ${quotePgIdent(input.newName)};`,
      );
    }
  }

  async dropObject(input: DropObjectInput): Promise<void> {
    const cascade = input.cascade ? " CASCADE" : "";
    if (input.kind === "database") {
      if (input.name === this.config.database) {
        throw new Error(
          `Cannot drop the active initial/maintenance database "${input.name}". Connect via another maintenance database (e.g. "postgres") first.`,
        );
      }
      await closePoolsForDatabase(this.config.id, input.name);
      await this.pool(this.config.database || "postgres").query(
        `DROP DATABASE ${quotePgIdent(input.name)};`,
      );
      return;
    }
    if (input.kind === "schema") {
      await this.pool(input.database).query(
        `DROP SCHEMA ${quotePgIdent(input.name)}${cascade};`,
      );
      return;
    }
    if (input.kind === "table" && input.schema) {
      await this.pool(input.database).query(
        `DROP TABLE ${quotePgIdent(input.schema)}.${quotePgIdent(input.name)}${cascade};`,
      );
      return;
    }
    if (input.kind === "view" && input.schema) {
      await this.pool(input.database).query(
        `DROP VIEW ${quotePgIdent(input.schema)}.${quotePgIdent(input.name)}${cascade};`,
      );
      return;
    }
    if (input.kind === "column" && input.schema && input.table) {
      await this.pool(input.database).query(
        `ALTER TABLE ${quotePgIdent(input.schema)}.${quotePgIdent(input.table)} DROP COLUMN ${quotePgIdent(input.name)}${cascade};`,
      );
    }
  }

  async truncateTable(database: string, schema: string, table: string): Promise<void> {
    await this.pool(database).query(
      `TRUNCATE TABLE ${quotePgIdent(schema)}.${quotePgIdent(table)};`,
    );
  }

  async getObjectProperties(object: DatabaseObjectRef): Promise<ObjectProperties> {
    if (object.type === "database") {
      const dbs = await this.discoverDatabases(true);
      const db = dbs.find((d) => d.name === object.name);
      return {
        name: object.name,
        type: "PostgreSQL Database",
        owner: db?.owner,
        encoding: db?.encoding,
        sizeBytes: db?.sizeBytes,
        extra: {
          "Allow Connections": db?.allowConnect ?? true,
          "Template Database": db?.isTemplate ?? false,
        },
      };
    }

    if (object.type === "table" && object.database && object.schema) {
      const details = await this.getTableDetails(
        object.database,
        object.schema,
        object.name,
      );
      return {
        name: `${object.schema}.${object.name}`,
        type: "PostgreSQL Table",
        extra: {
          Columns: details.columns.length,
          Indexes: details.indexes.length,
          Constraints: details.constraints.length,
        },
      };
    }

    return {
      name: object.name,
      type: object.type,
      extra: {
        Host: this.config.host,
        Port: this.config.port,
        Username: this.config.username,
      },
    };
  }

  async generateDDL(object: DatabaseObjectRef): Promise<string> {
    if (object.type === "database") {
      return `CREATE DATABASE ${quotePgIdent(object.name)};`;
    }
    if (object.type === "schema") {
      return `CREATE SCHEMA ${quotePgIdent(object.name)};`;
    }
    if (object.type === "table" && object.database && object.schema) {
      const details = await this.getTableDetails(
        object.database,
        object.schema,
        object.name,
      );
      const colLines = details.columns.map((c) => {
        const parts = [`    ${quotePgIdent(c.name)} ${c.dataType}`];
        if (!c.nullable) parts.push("NOT NULL");
        if (c.defaultValue) parts.push(`DEFAULT ${c.defaultValue}`);
        return parts.join(" ");
      });
      const conLines = details.constraints.map(
        (con) => `    CONSTRAINT ${quotePgIdent(con.name)} ${con.definition}`,
      );
      return `CREATE TABLE ${quotePgIdent(object.schema)}.${quotePgIdent(object.name)} (\n${[
        ...colLines,
        ...conLines,
      ].join(",\n")}\n);`;
    }
    return `-- DDL for ${object.type} ${object.name}`;
  }
}
