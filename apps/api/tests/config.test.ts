import { describe, expect, it } from "bun:test";
import {
  assertSupportedDeploymentTopology,
  getDeploymentMode,
  SUPPORTED_DEPLOYMENT_TOPOLOGY,
} from "../src/config/deployment";
import { validateEnv } from "../src/config/env";

describe("Environment Validation", () => {
  it("parses defaults cleanly", () => {
    const env = validateEnv({});
    expect(env.NODE_ENV).toBe("development");
    expect(env.HOST).toBe("127.0.0.1");
    expect(env.PORT).toBe(4000);
    expect(env.DATAGRIP_DEPLOYMENT_MODE).toBe("single-instance");
    expect(env.corsOrigins).toEqual(["http://localhost:3000", "http://127.0.0.1:3000"]);
    expect(env.DATAGRIP_BLOCK_PRIVATE_NETWORKS).toBe(false);
    expect(env.DATAGRIP_TRUST_PROXY).toBe(false);
    expect(env.DATAGRIP_COOKIE_SAME_SITE).toBe("Strict");
  });

  it("supports production config with REDIS_URL, API_HOST, API_PORT, and custom CORS origins", () => {
    const env = validateEnv({
      NODE_ENV: "production",
      API_HOST: "0.0.0.0",
      API_PORT: "8080",
      DATAGRIP_DEPLOYMENT_MODE: "distributed",
      REDIS_URL: "redis://redis:6379",
      DATAGRIP_CORS_ORIGINS: "https://app.example.com, https://staging.example.com",
      DATAGRIP_BLOCK_PRIVATE_NETWORKS: "true",
      DATAGRIP_TRUST_PROXY: "true",
      DATAGRIP_COOKIE_DOMAIN: ".example.com",
      DATAGRIP_COOKIE_SAME_SITE: "Lax",
    });
    expect(env.NODE_ENV).toBe("production");
    expect(env.HOST).toBe("0.0.0.0");
    expect(env.PORT).toBe(8080);
    expect(env.REDIS_URL).toBe("redis://redis:6379");
    expect(env.corsOrigins).toEqual([
      "https://app.example.com",
      "https://staging.example.com",
    ]);
    expect(env.DATAGRIP_BLOCK_PRIVATE_NETWORKS).toBe(true);
    expect(env.DATAGRIP_TRUST_PROXY).toBe(true);
    expect(env.DATAGRIP_COOKIE_DOMAIN).toBe(".example.com");
    expect(env.DATAGRIP_COOKIE_SAME_SITE).toBe("Lax");
  });

  it("rejects invalid port, missing production REDIS_URL, wildcard CORS, and distributed without REDIS_URL", () => {
    expect(() => validateEnv({ PORT: "99999" })).toThrow();
    expect(() => validateEnv({ PORT: "0" })).toThrow();
    expect(() => validateEnv({ NODE_ENV: "production" })).toThrow(/REDIS_URL/i);
    expect(() => validateEnv({ DATAGRIP_DEPLOYMENT_MODE: "multi-instance" })).toThrow(
      /REDIS_URL/i,
    );
    expect(() =>
      validateEnv({
        REDIS_URL: "redis://localhost:6379",
        DATAGRIP_CORS_ORIGINS: "*",
      }),
    ).toThrow(/Wildcard/i);
    expect(() => validateEnv({ REDIS_URL: "http://not-redis:6379" })).toThrow(/REDIS_URL/i);
  });

  it("enforces explicit, well-formed CORS origins in production and rejects wildcards or malformed values", () => {
    // Missing DATAGRIP_CORS_ORIGINS in production must fail (no silent localhost fallback)
    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        REDIS_URL: "redis://redis:6379",
      }),
    ).toThrow(/DATAGRIP_CORS_ORIGINS/i);

    // Empty DATAGRIP_CORS_ORIGINS in production must fail
    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        REDIS_URL: "redis://redis:6379",
        DATAGRIP_CORS_ORIGINS: "   ",
      }),
    ).toThrow(/DATAGRIP_CORS_ORIGINS/i);

    // Wildcard variants must fail
    for (const bad of ["*", "https://*.example.com", "https://app.example.com,*"]) {
      expect(() =>
        validateEnv({
          NODE_ENV: "production",
          REDIS_URL: "redis://redis:6379",
          DATAGRIP_CORS_ORIGINS: bad,
        }),
      ).toThrow(/Wildcard/i);
    }

    // Malformed origins, non-http(s) protocols, paths, credentials, and query/hash must fail
    for (const malformed of [
      "app.example.com",
      "ftp://app.example.com",
      "javascript:alert(1)",
      "https://app.example.com/api",
      "https://user:pass@app.example.com",
      "https://app.example.com?foo=bar",
      "https://app.example.com#frag",
    ]) {
      expect(() =>
        validateEnv({
          NODE_ENV: "production",
          REDIS_URL: "redis://redis:6379",
          DATAGRIP_CORS_ORIGINS: malformed,
        }),
      ).toThrow(/Invalid origin/i);
    }

    // Multiple explicit valid origins are normalized and deduplicated
    const multi = validateEnv({
      NODE_ENV: "production",
      REDIS_URL: "redis://redis:6379",
      DATAGRIP_CORS_ORIGINS:
        "https://APP.example.com, https://admin.example.com:8443, https://app.example.com",
    });
    expect(multi.corsOrigins).toEqual([
      "https://app.example.com",
      "https://admin.example.com:8443",
    ]);
  });
});

describe("Deployment Topology Validation", () => {
  it("accepts single-instance (dev) and distributed/multi-instance with REDIS_URL", () => {
    expect(SUPPORTED_DEPLOYMENT_TOPOLOGY).toBe("distributed");
    expect(getDeploymentMode(undefined)).toBe("single-instance");
    expect(() => assertSupportedDeploymentTopology("single", undefined, "development")).not.toThrow();
    expect(() =>
      assertSupportedDeploymentTopology("single-instance", undefined, "development"),
    ).not.toThrow();
    expect(() =>
      assertSupportedDeploymentTopology("distributed", "redis://redis:6379", "production"),
    ).not.toThrow();
  });

  it("fails closed for unsupported deployment topologies or missing REDIS_URL in production", () => {
    expect(() => assertSupportedDeploymentTopology("cluster")).toThrow(
      /Unsupported deployment topology/i,
    );
    expect(() =>
      assertSupportedDeploymentTopology("multi-instance", undefined, "development"),
    ).toThrow(/REDIS_URL/i);
    expect(() =>
      assertSupportedDeploymentTopology("single-instance", undefined, "production"),
    ).toThrow(/REDIS_URL/i);
  });
});
