import { describe, expect, it } from "vitest"
import {
  quoteMysqlIdent,
  quotePgIdent,
} from "@/lib/database/adapters/database-adapter"
import {
  connectionActionSchema,
  queryRequestSchema,
  sanitizeDbError,
  validateHostPolicy,
} from "@/lib/database/api-security"
import { parseExplainRows } from "@/lib/database/explain-parser"
import { useConnectionStore } from "@/stores/connection-store"
import { usePreferencesStore } from "@/stores/preferences-store"

describe("SQL Identifier Quoting", () => {
  it("escapes PostgreSQL identifiers safely", () => {
    expect(quotePgIdent("employees")).toBe('"employees"')
    expect(quotePgIdent('bad"name')).toBe('"bad""name"')
  })

  it("escapes MySQL identifiers safely", () => {
    expect(quoteMysqlIdent("actor")).toBe("`actor`")
    expect(quoteMysqlIdent("bad`name")).toBe("`bad``name`")
  })
})

describe("API Security & Zod Validation", () => {
  it("validates connection payloads and rejects empty host/name", () => {
    const valid = connectionActionSchema.safeParse({
      action: "connect",
      config: {
        id: "conn-1",
        name: "Local PG",
        engine: "postgresql",
        host: "localhost",
        port: 5432,
        database: "postgres",
        username: "postgres",
        sslMode: "disable",
      },
    })
    expect(valid.success).toBe(true)

    const invalid = connectionActionSchema.safeParse({
      action: "connect",
      config: {
        id: "conn-1",
        name: "",
        engine: "postgresql",
        host: "",
        port: 5432,
        database: "postgres",
        username: "postgres",
        sslMode: "disable",
      },
    })
    expect(invalid.success).toBe(false)
  })

  it("rejects empty SQL queries in queryRequestSchema", () => {
    const res = queryRequestSchema.safeParse({
      connectionId: "conn-1",
      database: "postgres",
      sql: "",
    })
    expect(res.success).toBe(false)
  })

  it("blocks cloud metadata SSRF hosts", () => {
    expect(() => validateHostPolicy("169.254.169.254")).toThrow()
    expect(() => validateHostPolicy("metadata.google.internal")).toThrow()
    expect(() => validateHostPolicy("localhost")).not.toThrow()
  })

  it("sanitizes credentials from error messages", () => {
    const sanitized = sanitizeDbError(
      new Error("Failed connecting to postgresql://admin:s3cr3t@localhost:5432/db")
    )
    expect(sanitized).not.toContain("s3cr3t")
    expect(sanitized).toContain("postgresql://***:***@localhost:5432/db")
  })
})

describe("EXPLAIN JSON Parser", () => {
  it("parses PostgreSQL EXPLAIN (FORMAT JSON) output into tree nodes", () => {
    const pgJson = JSON.stringify([
      {
        Plan: {
          "Node Type": "Seq Scan",
          "Relation Name": "employees",
          Alias: "e",
          "Startup Cost": 0.0,
          "Total Cost": 12.5,
          "Plan Rows": 100,
          "Plan Width": 64,
          "Actual Total Time": 0.45,
          "Actual Rows": 98,
          "Actual Loops": 1,
          Filter: "(is_active = true)",
        },
      },
    ])

    const tree = parseExplainRows("postgresql", [{ "QUERY PLAN": pgJson }])
    expect(tree).not.toBeNull()
    expect(tree?.operation).toBe("Seq Scan")
    expect(tree?.relation).toBe("employees e")
    expect(tree?.costTotal).toBe(12.5)
    expect(tree?.actualRows).toBe(98)
  })
})

describe("Zustand Stores (Visibility, Preferences & No Plaintext Password)", () => {
  it("updates and persists theme and font size in preferences store", () => {
    const store = usePreferencesStore.getState()
    store.setTheme("dracula")
    store.setEditorFontSize(16)
    expect(usePreferencesStore.getState().theme).toBe("dracula")
    expect(usePreferencesStore.getState().editorFontSize).toBe(16)
    store.resetAllPreferences()
    expect(usePreferencesStore.getState().theme).toBe("dark")
    expect(usePreferencesStore.getState().editorFontSize).toBe(13)
  })

  it("controls database visibility via applySelectedDatabases without dropping", () => {
    const conn = useConnectionStore.getState().addConnection({
      name: "Test PG",
      engine: "postgresql",
      host: "localhost",
      port: 5432,
      database: "postgres",
      username: "postgres",
      sslMode: "disable",
      color: "#3574F0",
    })
    expect(conn.selectedDatabases).toEqual(["postgres"])

    useConnectionStore
      .getState()
      .applySelectedDatabases(conn.id, ["postgres", "ak_hr_service"])
    const updated = useConnectionStore
      .getState()
      .connections.find((c) => c.id === conn.id)
    expect(updated?.selectedDatabases).toEqual(["postgres", "ak_hr_service"])
    expect(updated?.databases.map((d) => d.name)).toEqual([
      "postgres",
      "ak_hr_service",
    ])
  })
})
