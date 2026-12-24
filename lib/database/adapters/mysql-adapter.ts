import {
  type BackendQueryResult,
  type CreateObjectInput,
  type DatabaseAdapter,
  type DatabaseInfo,
  type DatabaseObjectRef,
  type DropObjectInput,
  type ObjectProperties,
  quoteMysqlIdent,
  type RenameObjectInput,
  type SchemaInfo,
  type SchemaObjectsInfo,
  type ServerConnectionConfig,
  type TableInfo,
} from "@/lib/database/adapters/database-adapter";
import { getMysqlPool } from "@/lib/database/connection-manager";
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

export class MysqlAdapter implements DatabaseAdapter {
  constructor(private readonly config: ServerConnectionConfig) {}

  private pool(database?: string) {
    return getMysqlPool(this.config, database);
  }

  async testConnection(): Promise<{ ok: boolean; version: string; latencyMs: number }> {
    const start = performance.now();
    const [rows] = await this.pool().query("SELECT VERSION() AS version");
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    const list = rows as { version: string }[];
    return {
      ok: true,
      version: `MySQL ${list[0]?.version ?? "8.x"}`,
      latencyMs,
    };
  }

  async discoverDatabases(): Promise<DatabaseInfo[]> {
    const [rows] = await this.pool().query("SHOW DATABASES");
    const list = rows as Record<string, string>[];
    return list.map((r) => {
      const name = Object.values(r)[0];
      return {
        name,
        owner: this.config.username,
        encoding: "utf8mb4",
        allowConnect: true,
        isTemplate: false,
      };
    });
  }

  async getSchemas(database: string): Promise<SchemaInfo[]> {
    return [{ name: database, owner: this.config.username, isSystem: false }];
  }

  async getTables(database: string, schema: string): Promise<TableInfo[]> {
    const targetDb = schema || database;
    const [rows] = await this.pool(targetDb).query(
      `SELECT TABLE_NAME AS name, COALESCE(TABLE_ROWS, 0) AS rowCount, COALESCE(DATA_LENGTH, 0) AS sizeBytes
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'
       ORDER BY TABLE_NAME`,
      [targetDb],
    );
    const list = rows as { name: string; rowCount: number; sizeBytes: number }[];
    return list.map((r) => ({
      name: r.name,
      rowCount: Number(r.rowCount) || 0,
      sizeBytes: Number(r.sizeBytes) || 0,
    }));
  }

  async getSchemaObjects(database: string, schema: string): Promise<SchemaObjectsInfo> {
    const targetDb = schema || database;
    const [tables, [viewRows]] = await Promise.all([
      this.getTables(database, targetDb),
      this.pool(targetDb).query(
        `SELECT TABLE_NAME AS name, VIEW_DEFINITION AS definition
         FROM information_schema.VIEWS
         WHERE TABLE_SCHEMA = ?
         ORDER BY TABLE_NAME`,
        [targetDb],
      ),
    ]);

    const views = (viewRows as { name: string; definition: string }[]).map((v) => ({
      id: `view-${targetDb}-${v.name}`,
      name: v.name,
      columns: [],
      definition: `CREATE VIEW ${quoteMysqlIdent(v.name)} AS\n${v.definition ?? ""};`,
    }));

    return {
      tables,
      views,
      functions: [],
      procedures: [],
      sequences: [],
      types: [],
    };
  }

  async getColumns(
    database: string,
    schema: string,
    table: string,
  ): Promise<ColumnMetadata[]> {
    const targetDb = schema || database;
    const [rows] = await this.pool(targetDb).query(
      `SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_KEY
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
       ORDER BY ORDINAL_POSITION`,
      [targetDb, table],
    );
    const list = rows as {
      COLUMN_NAME: string;
      COLUMN_TYPE: string;
      IS_NULLABLE: string;
      COLUMN_DEFAULT: string | null;
      COLUMN_KEY: string;
    }[];

    return list.map((r) => ({
      name: r.COLUMN_NAME,
      dataType: r.COLUMN_TYPE,
      nullable: r.IS_NULLABLE === "YES",
      defaultValue: r.COLUMN_DEFAULT ?? undefined,
      isPrimaryKey: r.COLUMN_KEY === "PRI",
      isForeignKey: r.COLUMN_KEY === "MUL",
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
    const columns = await this.getColumns(database, schema, table);
    return { columns, indexes: [], foreignKeys: [], constraints: [] };
  }

  async executeQuery(database: string, sql: string): Promise<BackendQueryResult> {
    const start = performance.now();
    const [rawRows, fields] = await this.pool(database).query(sql);
    const executionTimeMs = Math.max(1, Math.round(performance.now() - start));

    if (Array.isArray(rawRows)) {
      const cols = (fields ?? []).map((f) => ({
        name: f.name,
        dataType: "mysql",
      }));
      const rows: RowRecord[] = (rawRows as Record<string, unknown>[]).map((row) => {
        const mapped: RowRecord = {};
        for (const [k, v] of Object.entries(row)) {
          mapped[k] = toCellValue(v);
        }
        return mapped;
      });
      return {
        columns: cols,
        rows,
        rowCount: rows.length,
        executionTimeMs,
      };
    }

    const okPacket = rawRows as { affectedRows?: number };
    return {
      columns: [{ name: "status", dataType: "text" }],
      rows: [{ status: `OK (${okPacket.affectedRows ?? 0} rows affected)` }],
      rowCount: 1,
      affectedRows: okPacket.affectedRows,
      executionTimeMs,
    };
  }

  async createObject(input: CreateObjectInput): Promise<void> {
    if (input.kind === "database" || input.kind === "schema") {
      await this.pool().query(`CREATE DATABASE ${quoteMysqlIdent(input.name)};`);
      return;
    }
    if (input.kind === "table") {
      await this.pool(input.database).query(
        `CREATE TABLE ${quoteMysqlIdent(input.name)} (id INT AUTO_INCREMENT PRIMARY KEY);`,
      );
    }
  }

  async renameObject(input: RenameObjectInput): Promise<void> {
    if (input.kind === "table") {
      await this.pool(input.database).query(
        `RENAME TABLE ${quoteMysqlIdent(input.oldName)} TO ${quoteMysqlIdent(input.newName)};`,
      );
    }
  }

  async dropObject(input: DropObjectInput): Promise<void> {
    if (input.kind === "database" || input.kind === "schema") {
      await this.pool().query(`DROP DATABASE ${quoteMysqlIdent(input.name)};`);
      return;
    }
    if (input.kind === "table") {
      await this.pool(input.database).query(`DROP TABLE ${quoteMysqlIdent(input.name)};`);
    }
  }

  async truncateTable(database: string, _schema: string, table: string): Promise<void> {
    await this.pool(database).query(`TRUNCATE TABLE ${quoteMysqlIdent(table)};`);
  }

  async getObjectProperties(object: DatabaseObjectRef): Promise<ObjectProperties> {
    return {
      name: object.name,
      type: `MySQL ${object.type}`,
      owner: this.config.username,
      encoding: "utf8mb4",
      extra: {
        Host: this.config.host,
        Port: this.config.port,
      },
    };
  }

  async generateDDL(object: DatabaseObjectRef): Promise<string> {
    if (object.type === "table" && object.database) {
      const [rows] = await this.pool(object.database).query(
        `SHOW CREATE TABLE ${quoteMysqlIdent(object.name)}`,
      );
      const first = (rows as Record<string, string>[])[0];
      return first?.["Create Table"] ?? `-- CREATE TABLE ${object.name}`;
    }
    return `-- DDL for ${object.type} ${object.name}`;
  }
}
