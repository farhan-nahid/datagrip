import { afterEach, describe, expect, it } from "bun:test";
import type { ServerConnectionConfig } from "@datagrip/contracts";
import {
  closeAllPools,
  getAdapterForConfig,
  getMysqlPool,
  getPgPool,
  prepareValidatedConnectionConfig,
  registerConnectionConfig,
} from "../src/database/connection-manager";
import {
  classifyIpAddress,
  isMetadataHostname,
  resolveAndValidateHost,
  validateHostPolicy,
  validatePort,
} from "../src/database/host-policy";

const originalBlockPrivate = process.env.DATAGRIP_BLOCK_PRIVATE_NETWORKS;

afterEach(() => {
  if (originalBlockPrivate === undefined) {
    delete process.env.DATAGRIP_BLOCK_PRIVATE_NETWORKS;
  } else {
    process.env.DATAGRIP_BLOCK_PRIVATE_NETWORKS = originalBlockPrivate;
  }
});

describe("Host Policy & SSRF Protection", () => {
  it("blocks cloud metadata hostnames and IPs", () => {
    expect(isMetadataHostname("169.254.169.254")).toBe(true);
    expect(isMetadataHostname("metadata.google.internal")).toBe(true);
    expect(() => validateHostPolicy("169.254.169.254")).toThrow(/metadata/i);
    expect(() => validateHostPolicy("169.254.170.2")).toThrow(/metadata/i);
    expect(() => validateHostPolicy("100.100.100.200")).toThrow(/metadata/i);
    expect(() => validateHostPolicy("fd00:ec2::254")).toThrow(/metadata/i);
    expect(() => validateHostPolicy("metadata.google.internal")).toThrow(/metadata/i);
    expect(() => validateHostPolicy("::ffff:169.254.169.254")).toThrow(/metadata/i);
  });

  it("allows local and public hosts by default while classifying internal ranges", () => {
    expect(() => validateHostPolicy("localhost")).not.toThrow();
    expect(() => validateHostPolicy("127.0.0.1")).not.toThrow();
    expect(() => validateHostPolicy("8.8.8.8")).not.toThrow();
    expect(classifyIpAddress("10.0.0.1")?.blocked).toBe(true);
    expect(classifyIpAddress("10.0.0.1")?.alwaysBlocked).toBe(false);
    expect(classifyIpAddress("8.8.8.8")?.blocked).toBe(false);
  });

  it("blocks internal networks when DATAGRIP_BLOCK_PRIVATE_NETWORKS=true", () => {
    process.env.DATAGRIP_BLOCK_PRIVATE_NETWORKS = "true";
    expect(() => validateHostPolicy("127.0.0.1")).toThrow(/blocked/i);
    expect(() => validateHostPolicy("10.0.0.5")).toThrow(/blocked/i);
    expect(() => validateHostPolicy("192.168.1.10")).toThrow(/blocked/i);
    expect(() => validateHostPolicy("::1")).toThrow(/blocked/i);
    expect(() => validateHostPolicy("8.8.8.8")).not.toThrow();
  });

  it("resolves hostnames, blocks metadata DNS answers, and pins validated IP to prevent DNS rebinding", async () => {
    const publicLookup = async () => [
      { address: "2001:4860:4860::8888", family: 6 },
      { address: "93.184.216.34", family: 4 },
    ];
    const resolved = await resolveAndValidateHost("db.example.com", publicLookup);
    expect(resolved.pinnedAddress).toBe("93.184.216.34");
    expect(resolved.pinnedFamily).toBe(4);
    expect(resolved.addresses.length).toBe(2);

    const metadataRebindLookup = async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "169.254.169.254", family: 4 },
    ];
    await expect(
      resolveAndValidateHost("rebind.evil.test", metadataRebindLookup),
    ).rejects.toThrow(/metadata/i);
  });

  it("validates database ports", () => {
    expect(() => validatePort(5432)).not.toThrow();
    expect(() => validatePort(3306)).not.toThrow();
    expect(() => validatePort(0)).toThrow(/Invalid database port/i);
    expect(() => validatePort(70000)).toThrow(/Invalid database port/i);
    expect(() => validatePort(3.14)).toThrow(/Invalid database port/i);
  });

  it("pins validated IP for drivers while preserving original hostname for TLS servername", async () => {
    const baseConfig: ServerConnectionConfig = {
      id: "ssrf-tls-test",
      name: "Remote PG",
      engine: "postgresql",
      host: "db.prod.example.com",
      port: 5432,
      database: "app",
      username: "app",
      password: "secret",
      sslMode: "verify-full",
    };

    const validated = await prepareValidatedConnectionConfig(baseConfig, async () => [
      { address: "93.184.216.34", family: 4 },
    ]);
    expect(validated.host).toBe("db.prod.example.com");
    expect(validated.resolvedAddress).toBe("93.184.216.34");

    const pgPool = getPgPool(validated, "app") as unknown as {
      options: { host: string; ssl: { servername?: string; rejectUnauthorized?: boolean } };
    };
    expect(pgPool.options.host).toBe("93.184.216.34");
    expect(pgPool.options.ssl.servername).toBe("db.prod.example.com");
    expect(pgPool.options.ssl.rejectUnauthorized).toBe(true);

    const mysqlPool = getMysqlPool(
      { ...validated, id: "ssrf-tls-mysql", engine: "mysql", port: 3306 },
      "app",
    ) as unknown as {
      pool: { config: { connectionConfig: { host: string; ssl?: { servername?: string } } } };
    };
    expect(mysqlPool.pool.config.connectionConfig.host).toBe("93.184.216.34");
    expect(mysqlPool.pool.config.connectionConfig.ssl?.servername).toBe(
      "db.prod.example.com",
    );

    await closeAllPools();
  });

  it("prevents bypassing host/metadata/port validation on direct connection-manager calls", async () => {
    const metadataConfig: ServerConnectionConfig = {
      id: "ssrf-bypass-1",
      name: "Evil Metadata",
      engine: "postgresql",
      host: "169.254.169.254",
      port: 5432,
      database: "postgres",
      username: "postgres",
      sslMode: "disable",
    };

    expect(() => registerConnectionConfig(metadataConfig, "sess-1")).toThrow(/metadata/i);
    expect(() => getPgPool(metadataConfig, "postgres")).toThrow(/metadata/i);
    expect(() =>
      getMysqlPool({ ...metadataConfig, engine: "mysql", port: 3306 }, "mysql"),
    ).toThrow(/metadata/i);
    expect(() => getAdapterForConfig(metadataConfig)).toThrow(/metadata/i);

    const forgedResolvedConfig: ServerConnectionConfig = {
      ...metadataConfig,
      id: "ssrf-bypass-2",
      host: "db.example.com",
      resolvedAddress: "169.254.169.254",
    };
    expect(() => registerConnectionConfig(forgedResolvedConfig, "sess-1")).toThrow(
      /metadata/i,
    );
    expect(() => getPgPool(forgedResolvedConfig, "postgres")).toThrow(/metadata/i);

    const badPortConfig: ServerConnectionConfig = {
      ...metadataConfig,
      id: "ssrf-bypass-3",
      host: "127.0.0.1",
      port: 0,
    };
    expect(() => registerConnectionConfig(badPortConfig, "sess-1")).toThrow(/port/i);
  });
});
