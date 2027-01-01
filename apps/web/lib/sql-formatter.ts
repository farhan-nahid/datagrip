import type { DatabaseEngine } from "@datagrip/contracts";
import { format, type SqlLanguage } from "sql-formatter";

export interface FormatSqlOptions {
  engine?: DatabaseEngine;
  tabWidth?: number;
  keywordCase?: "upper" | "lower" | "preserve";
}

const ENGINE_TO_DIALECT: Record<DatabaseEngine, SqlLanguage> = {
  postgresql: "postgresql",
  mysql: "mysql",
  mariadb: "mariadb",
  sqlite: "sqlite",
  mssql: "transactsql",
  mongodb: "sql",
};

export function formatSql(sql: string, options: FormatSqlOptions = {}): string {
  const { engine = "postgresql", tabWidth = 4, keywordCase = "upper" } = options;
  try {
    return format(sql, {
      language: ENGINE_TO_DIALECT[engine] ?? "postgresql",
      tabWidth,
      keywordCase,
      linesBetweenQueries: 2,
    });
  } catch {
    return sql;
  }
}
