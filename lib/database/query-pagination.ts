import type { BackendQueryResult } from "@/lib/database/adapters/database-adapter";
import type { DatabaseEngine, RowRecord } from "@/types/database";

export const DEFAULT_QUERY_RESULT_LIMIT = 500;
export const DEFAULT_QUERY_RESULT_LIMIT_MAX = 5000;
const MAX_CONFIGURABLE_LIMIT = 1_000_000;

export interface ResolvedQueryPage {
  limit: number;
  offset: number;
  maxLimit: number;
}

export interface PreparedPaginatedSql {
  sql: string;
  params: number[];
  wrapped: boolean;
}

interface SqlAnalysis {
  allWords: string[];
  topLevelWords: string[];
  singleStatement: boolean;
  trimmedSql: string;
}

function isIdentifierStart(char: string): boolean {
  return /[A-Za-z_]/.test(char);
}

function isIdentifierPart(char: string): boolean {
  return /[A-Za-z0-9_$]/.test(char);
}

function analyzeSql(sql: string): SqlAnalysis {
  const allWords: string[] = [];
  const topLevelWords: string[] = [];
  let depth = 0;
  let index = 0;
  let lastTopLevelSemicolon = -1;
  let terminated = false;
  let multiStatement = false;
  const length = sql.length;

  const markTerminatedContent = () => {
    if (terminated) multiStatement = true;
  };

  while (index < length) {
    const char = sql[index];
    const next = sql[index + 1];

    if (/\s/.test(char)) {
      index += 1;
      continue;
    }

    if (char === "-" && next === "-") {
      const newline = sql.indexOf("\n", index + 2);
      index = newline === -1 ? length : newline + 1;
      continue;
    }

    if (char === "/" && next === "*") {
      let commentDepth = 1;
      index += 2;
      while (index < length && commentDepth > 0) {
        if (sql[index] === "/" && sql[index + 1] === "*") {
          commentDepth += 1;
          index += 2;
        } else if (sql[index] === "*" && sql[index + 1] === "/") {
          commentDepth -= 1;
          index += 2;
        } else {
          index += 1;
        }
      }
      continue;
    }

    if (char === "'" || char === '"' || char === "`") {
      markTerminatedContent();
      const quote = char;
      index += 1;
      while (index < length) {
        const current = sql[index];
        if (current === "\\") {
          index += 2;
          continue;
        }
        if (current === quote) {
          if (sql[index + 1] === quote) {
            index += 2;
            continue;
          }
          index += 1;
          break;
        }
        index += 1;
      }
      continue;
    }

    if (char === "$") {
      const dollarMatch = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(index));
      if (dollarMatch) {
        markTerminatedContent();
        const delimiter = dollarMatch[0];
        const closing = sql.indexOf(delimiter, index + delimiter.length);
        index = closing === -1 ? length : closing + delimiter.length;
        continue;
      }
    }

    if (char === ";") {
      if (depth === 0) {
        if (terminated) {
          index += 1;
          continue;
        }
        terminated = true;
        lastTopLevelSemicolon = index;
      }
      index += 1;
      continue;
    }

    if (isIdentifierStart(char)) {
      markTerminatedContent();
      let end = index + 1;
      while (end < length && isIdentifierPart(sql[end])) end += 1;
      const word = sql.slice(index, end).toLowerCase();
      allWords.push(word);
      if (depth === 0) topLevelWords.push(word);
      index = end;
      continue;
    }

    if (char === "(") {
      markTerminatedContent();
      depth += 1;
      index += 1;
      continue;
    }
    if (char === ")") {
      markTerminatedContent();
      if (depth > 0) depth -= 1;
      index += 1;
      continue;
    }

    // Any other punctuation/non-whitespace token is content.
    markTerminatedContent();
    index += 1;
  }

  const trimmedSql = (
    lastTopLevelSemicolon >= 0 ? sql.slice(0, lastTopLevelSemicolon) : sql
  ).trim();

  return {
    allWords,
    topLevelWords,
    singleStatement: !multiStatement,
    trimmedSql,
  };
}

function isWrappableSelect(sql: string): { wrappable: boolean; trimmedSql: string } {
  const analysis = analyzeSql(sql);
  const { topLevelWords, allWords, trimmedSql } = analysis;
  if (!analysis.singleStatement || !trimmedSql) {
    return { wrappable: false, trimmedSql: sql.trim() };
  }

  const first = topLevelWords[0];
  if (first === "select") {
    return {
      wrappable: !topLevelWords.includes("into"),
      trimmedSql,
    };
  }
  if (first === "with") {
    const performsTopLevelDml = allWords.some((word) =>
      ["insert", "update", "delete", "merge"].includes(word),
    );
    return {
      wrappable:
        !performsTopLevelDml &&
        topLevelWords.includes("select") &&
        !topLevelWords.includes("into"),
      trimmedSql,
    };
  }
  return { wrappable: false, trimmedSql };
}

function readPositiveEnvInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw || !/^\d+$/.test(raw)) return fallback;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, MAX_CONFIGURABLE_LIMIT);
}

export function resolveQueryPage(limit?: number, offset?: number): ResolvedQueryPage {
  const maxLimit = readPositiveEnvInt(
    "DATAGRIP_QUERY_RESULT_LIMIT_MAX",
    DEFAULT_QUERY_RESULT_LIMIT_MAX,
  );
  const configuredDefault = readPositiveEnvInt(
    "DATAGRIP_QUERY_RESULT_LIMIT",
    DEFAULT_QUERY_RESULT_LIMIT,
  );
  const defaultLimit = Math.min(configuredDefault, maxLimit);
  const requestedLimit =
    typeof limit === "number" && Number.isFinite(limit)
      ? Math.floor(limit)
      : defaultLimit;
  const requestedOffset =
    typeof offset === "number" && Number.isFinite(offset) ? Math.floor(offset) : 0;
  return {
    limit: Math.min(Math.max(requestedLimit, 1), maxLimit),
    offset: Math.min(Math.max(requestedOffset, 0), Number.MAX_SAFE_INTEGER),
    maxLimit,
  };
}

export function wrapSqlForPagination(
  sql: string,
  engine: DatabaseEngine,
  limitPlusOne: number,
  offset: number,
): PreparedPaginatedSql {
  if (engine !== "postgresql" && engine !== "mysql" && engine !== "mariadb") {
    return { sql, params: [], wrapped: false };
  }
  const { wrappable, trimmedSql } = isWrappableSelect(sql);
  if (!wrappable) {
    return { sql, params: [], wrapped: false };
  }

  if (engine === "postgresql") {
    return {
      sql: `SELECT * FROM (\n${trimmedSql}\n) AS "datagrip_page" LIMIT $1 OFFSET $2`,
      params: [limitPlusOne, offset],
      wrapped: true,
    };
  }
  return {
    sql: `SELECT * FROM (\n${trimmedSql}\n) AS \`datagrip_page\` LIMIT ? OFFSET ?`,
    params: [limitPlusOne, offset],
    wrapped: true,
  };
}

export function applyResultPagination<T extends BackendQueryResult>(
  result: T,
  page: ResolvedQueryPage,
  wrapped: boolean,
): T {
  const fetchedRows = result.rows;
  let rows: RowRecord[];
  let hasMore: boolean;

  if (wrapped) {
    hasMore = fetchedRows.length > page.limit;
    rows = hasMore ? fetchedRows.slice(0, page.limit) : fetchedRows;
  } else {
    const start = Math.min(page.offset, fetchedRows.length);
    rows = fetchedRows.slice(start, start + page.limit);
    hasMore = fetchedRows.length > start + page.limit;
  }

  return {
    ...result,
    rows,
    rowCount: rows.length,
    limit: page.limit,
    offset: page.offset,
    hasMore,
    truncated: hasMore,
    paginated: true,
  };
}
