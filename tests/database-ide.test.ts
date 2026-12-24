import { afterEach, describe, expect, it, vi } from "vitest";
import { quoteMysqlIdent, quotePgIdent } from "@/lib/database/adapters/database-adapter";
import {
  connectionActionSchema,
  queryRequestSchema,
  sanitizeDbError,
  verifyCsrfOrigin,
} from "@/lib/database/api-security";
import { assertSupportedDeploymentTopology } from "@/lib/database/deployment";
import { parseExplainRows } from "@/lib/database/explain-parser";
import { resolveAndValidateHost, validateHostPolicy } from "@/lib/database/host-policy";
import { useConnectionStore } from "@/stores/connection-store";
import { usePreferencesStore } from "@/stores/preferences-store";

describe("SQL Identifier Quoting", () => {
  it("escapes PostgreSQL identifiers safely", () => {
    expect(quotePgIdent("employees")).toBe('"employees"');
    expect(quotePgIdent('bad"name')).toBe('"bad""name"');
  });

  it("escapes MySQL identifiers safely", () => {
    expect(quoteMysqlIdent("actor")).toBe("`actor`");
    expect(quoteMysqlIdent("bad`name")).toBe("`bad``name`");
  });
});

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
    });
    expect(valid.success).toBe(true);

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
    });
    expect(invalid.success).toBe(false);
  });

  it("rejects empty SQL queries in queryRequestSchema", () => {
    const res = queryRequestSchema.safeParse({
      connectionId: "conn-1",
      database: "postgres",
      sql: "",
    });
    expect(res.success).toBe(false);
  });

  it("blocks cloud metadata SSRF hosts", () => {
    expect(() => validateHostPolicy("169.254.169.254")).toThrow();
    expect(() => validateHostPolicy("metadata.google.internal")).toThrow();
    expect(() => validateHostPolicy("localhost")).toThrow(/loopback/i);
  });

  it("sanitizes credentials from error messages", () => {
    const sanitized = sanitizeDbError(
      new Error("Failed connecting to postgresql://admin:s3cr3t@localhost:5432/db"),
    );
    expect(sanitized).not.toContain("s3cr3t");
    expect(sanitized).toContain("postgresql://***:***@localhost:5432/db");
  });
});

describe("CSRF Origin Verification", () => {
  const validHeaders = {
    host: "127.0.0.1:3000",
    origin: "http://127.0.0.1:3000",
    "content-type": "application/json",
  };

  function mutationRequest(headers: Record<string, string> = validHeaders) {
    return new Request("http://127.0.0.1:3000/api/db/query", {
      method: "POST",
      headers,
    });
  }

  it("accepts same-origin browser mutation requests", () => {
    expect(() => verifyCsrfOrigin(mutationRequest())).not.toThrow();
    expect(() =>
      verifyCsrfOrigin(
        mutationRequest({ ...validHeaders, "sec-fetch-site": "same-origin" }),
      ),
    ).not.toThrow();
  });

  it("rejects missing, malformed, null, credentialed, and path-bearing Origin headers", () => {
    const noOrigin = Object.fromEntries(
      Object.entries(validHeaders).filter(([key]) => key !== "origin"),
    );
    expect(() => verifyCsrfOrigin(mutationRequest(noOrigin))).toThrow(/Missing Origin/i);
    expect(() =>
      verifyCsrfOrigin(mutationRequest({ ...validHeaders, origin: "not-a-url" })),
    ).toThrow(/Invalid Origin/i);
    expect(() =>
      verifyCsrfOrigin(mutationRequest({ ...validHeaders, origin: "null" })),
    ).toThrow(/Untrusted Origin/i);
    expect(() =>
      verifyCsrfOrigin(
        mutationRequest({ ...validHeaders, origin: "http://user:pass@127.0.0.1:3000" }),
      ),
    ).toThrow(/Untrusted Origin/i);
    expect(() =>
      verifyCsrfOrigin(
        mutationRequest({ ...validHeaders, origin: "http://127.0.0.1:3000/path" }),
      ),
    ).toThrow(/Untrusted Origin/i);
    expect(() =>
      verifyCsrfOrigin(
        mutationRequest({ ...validHeaders, origin: "ftp://127.0.0.1:3000" }),
      ),
    ).toThrow(/Invalid Origin scheme/i);
  });

  it("rejects cross-origin, cross-scheme, cross-site, and missing/invalid Host requests", () => {
    expect(() =>
      verifyCsrfOrigin(
        mutationRequest({ ...validHeaders, origin: "http://evil.example:3000" }),
      ),
    ).toThrow(/Cross-origin/i);
    expect(() =>
      verifyCsrfOrigin(
        mutationRequest({ ...validHeaders, origin: "https://127.0.0.1:3000" }),
      ),
    ).toThrow(/Cross-origin/i);
    expect(() =>
      verifyCsrfOrigin(
        mutationRequest({ ...validHeaders, "sec-fetch-site": "cross-site" }),
      ),
    ).toThrow(/Cross-site/i);
    expect(() =>
      verifyCsrfOrigin(mutationRequest({ ...validHeaders, host: "127.0.0.1:3000,evil" })),
    ).toThrow(/Invalid Host/i);
    expect(() =>
      verifyCsrfOrigin(mutationRequest({ origin: "http://127.0.0.1:3000" })),
    ).toThrow(/Host/i);
  });
});

describe("Host SSRF and DNS Rebinding Policy", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("blocks loopback, private, link-local, multicast, CGNAT, and documentation literals by default", () => {
    for (const host of [
      "127.0.0.1",
      "10.0.0.1",
      "172.16.0.1",
      "192.168.1.10",
      "169.254.1.1",
      "100.64.0.1",
      "224.0.0.1",
      "0.0.0.0",
      "::1",
      "::",
      "fc00::1",
      "fd12::1",
      "fe80::1",
      "ff02::1",
      "::ffff:10.0.0.5",
      "::ffff:127.0.0.1",
      "64:ff9b::7f00:1",
      "2002:7f00:1::1",
      "fd00:0ec2:0000:0000:0000:0000:0000:0254",
    ]) {
      expect(() => validateHostPolicy(host), host).toThrow();
    }
  });

  it("always blocks metadata endpoints even when explicitly allowlisted", () => {
    vi.stubEnv(
      "ALLOWED_DB_HOSTS",
      "169.254.169.254,fd00:ec2::254,metadata.google.internal",
    );
    expect(() => validateHostPolicy("169.254.169.254")).toThrow(/metadata/i);
    expect(() => validateHostPolicy("fd00:ec2::254")).toThrow(/metadata/i);
    expect(() => validateHostPolicy("metadata.google.internal")).toThrow(/metadata/i);
  });

  it("allows private/loopback hosts only when explicitly allowlisted and public IPs in non-production", () => {
    expect(() => validateHostPolicy("8.8.8.8")).not.toThrow();
    expect(() => validateHostPolicy("127.0.0.1")).toThrow();
    vi.stubEnv("ALLOWED_DB_HOSTS", "127.0.0.1,localhost");
    expect(() => validateHostPolicy("127.0.0.1")).not.toThrow();
    expect(() => validateHostPolicy("localhost")).not.toThrow();
    expect(() => validateHostPolicy("10.1.2.3")).toThrow();
  });

  it("requires ALLOWED_DB_HOSTS in production for public hosts", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => validateHostPolicy("8.8.8.8")).toThrow(/ALLOWED_DB_HOSTS/i);
    vi.stubEnv("ALLOWED_DB_HOSTS", "8.8.8.8");
    expect(() => validateHostPolicy("8.8.8.8")).not.toThrow();
  });

  it("resolves DNS, rejects mixed public/private answers, and returns a pinned validated address", async () => {
    const publicLookup = vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]);
    const resolved = await resolveAndValidateHost("db.example.com", publicLookup);
    expect(publicLookup).toHaveBeenCalledTimes(1);
    expect(resolved.pinnedAddress).toBe("93.184.216.34");
    expect(resolved.pinnedFamily).toBe(4);

    const rebindingLookup = vi.fn(async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ]);
    await expect(
      resolveAndValidateHost("rebind.example.com", rebindingLookup),
    ).rejects.toThrow(/private/i);

    const metadataLookup = vi.fn(async () => [{ address: "169.254.169.254", family: 4 }]);
    await expect(
      resolveAndValidateHost("metadata.evil.test", metadataLookup),
    ).rejects.toThrow(/metadata/i);

    const v6Lookup = vi.fn(async () => [{ address: "::1", family: 6 }]);
    await expect(resolveAndValidateHost("loop.example.com", v6Lookup)).rejects.toThrow(
      /loopback/i,
    );
  });

  it("pins a validated address for an allowlisted localhost name", async () => {
    vi.stubEnv("ALLOWED_DB_HOSTS", "localhost");
    const lookup = vi.fn(async () => [
      { address: "127.0.0.1", family: 4 },
      { address: "::1", family: 6 },
    ]);
    const resolved = await resolveAndValidateHost("localhost", lookup);
    expect(resolved.pinnedAddress).toBe("127.0.0.1");
    expect(resolved.addresses).toHaveLength(2);
  });

  it("fails closed for unsupported multi-instance deployment topology", () => {
    expect(() => assertSupportedDeploymentTopology()).not.toThrow();
    vi.stubEnv("DATAGRIP_DEPLOYMENT_MODE", "multi-instance");
    expect(() => assertSupportedDeploymentTopology()).toThrow(
      /single application instance/i,
    );
  });
});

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
    ]);

    const tree = parseExplainRows("postgresql", [{ "QUERY PLAN": pgJson }]);
    expect(tree).not.toBeNull();
    expect(tree?.operation).toBe("Seq Scan");
    expect(tree?.relation).toBe("employees e");
    expect(tree?.costTotal).toBe(12.5);
    expect(tree?.actualRows).toBe(98);
  });
});

describe("Zustand Stores (Visibility, Preferences & No Plaintext Password)", () => {
  it("updates and persists theme and font size in preferences store", () => {
    const store = usePreferencesStore.getState();
    store.setTheme("dracula");
    store.setEditorFontSize(16);
    expect(usePreferencesStore.getState().theme).toBe("dracula");
    expect(usePreferencesStore.getState().editorFontSize).toBe(16);
    store.resetAllPreferences();
    expect(usePreferencesStore.getState().theme).toBe("dark");
    expect(usePreferencesStore.getState().editorFontSize).toBe(13);
  });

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
    });
    expect(conn.selectedDatabases).toEqual(["postgres"]);

    useConnectionStore
      .getState()
      .applySelectedDatabases(conn.id, ["postgres", "ak_hr_service"]);
    const updated = useConnectionStore
      .getState()
      .connections.find((c) => c.id === conn.id);
    expect(updated?.selectedDatabases).toEqual(["postgres", "ak_hr_service"]);
    expect(updated?.databases.map((d) => d.name)).toEqual(["postgres", "ak_hr_service"]);
  });
});
