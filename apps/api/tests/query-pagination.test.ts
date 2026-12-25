import { describe, expect, it } from "bun:test";
import type { BackendQueryResult } from "@datagrip/contracts";
import {
  applyResultPagination,
  DEFAULT_QUERY_RESULT_LIMIT,
  resolveQueryPage,
  wrapSqlForPagination,
} from "../src/database/query-pagination";

describe("Query Pagination", () => {
  it("resolves default and clamped page bounds", () => {
    expect(resolveQueryPage()).toEqual({
      limit: DEFAULT_QUERY_RESULT_LIMIT,
      offset: 0,
      maxLimit: 5000,
    });
    expect(resolveQueryPage(0, -10)).toEqual({
      limit: 1,
      offset: 0,
      maxLimit: 5000,
    });
    expect(resolveQueryPage(99999, 25)).toEqual({
      limit: 5000,
      offset: 25,
      maxLimit: 5000,
    });
  });

  it("wraps single SELECT and CTE queries for PostgreSQL and MySQL", () => {
    const pg = wrapSqlForPagination("SELECT * FROM users;", "postgresql", 51, 10);
    expect(pg.wrapped).toBe(true);
    expect(pg.params).toEqual([51, 10]);
    expect(pg.sql).toContain('AS "datagrip_page" LIMIT $1 OFFSET $2');

    const mysql = wrapSqlForPagination(
      "WITH active AS (SELECT id FROM users) SELECT * FROM active;",
      "mysql",
      26,
      0,
    );
    expect(mysql.wrapped).toBe(true);
    expect(mysql.params).toEqual([26, 0]);
    expect(mysql.sql).toContain("AS `datagrip_page` LIMIT ? OFFSET ?");
  });

  it("does not wrap multi-statement, DML, or SELECT INTO queries", () => {
    expect(
      wrapSqlForPagination("SELECT 1; SELECT 2;", "postgresql", 11, 0).wrapped,
    ).toBe(false);
    expect(
      wrapSqlForPagination("INSERT INTO t VALUES (1)", "postgresql", 11, 0).wrapped,
    ).toBe(false);
    expect(
      wrapSqlForPagination("SELECT * INTO copy_t FROM t", "postgresql", 11, 0).wrapped,
    ).toBe(false);
    expect(
      wrapSqlForPagination(
        "WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d",
        "postgresql",
        11,
        0,
      ).wrapped,
    ).toBe(false);
  });

  it("computes hasMore and slices wrapped limit+1 results", () => {
    const raw: BackendQueryResult = {
      columns: [{ name: "id", dataType: "int4" }],
      rows: [{ id: 1 }, { id: 2 }, { id: 3 }],
      rowCount: 3,
      executionTimeMs: 4,
    };
    const paged = applyResultPagination(
      raw,
      { limit: 2, offset: 0, maxLimit: 5000 },
      true,
    );
    expect(paged.rows).toEqual([{ id: 1 }, { id: 2 }]);
    expect(paged.rowCount).toBe(2);
    expect(paged.hasMore).toBe(true);
    expect(paged.truncated).toBe(true);
    expect(paged.paginated).toBe(true);
  });
});
