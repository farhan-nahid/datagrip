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
  });

  it("supports API_HOST, API_PORT, and custom CORS origins", () => {
    const env = validateEnv({
      NODE_ENV: "production",
      API_HOST: "0.0.0.0",
      API_PORT: "8080",
      DATAGRIP_DEPLOYMENT_MODE: "single",
      DATAGRIP_CORS_ORIGINS: "https://app.example.com, https://staging.example.com",
      DATAGRIP_BLOCK_PRIVATE_NETWORKS: "true",
    });
    expect(env.NODE_ENV).toBe("production");
    expect(env.HOST).toBe("0.0.0.0");
    expect(env.PORT).toBe(8080);
    expect(env.corsOrigins).toEqual([
      "https://app.example.com",
      "https://staging.example.com",
    ]);
    expect(env.DATAGRIP_BLOCK_PRIVATE_NETWORKS).toBe(true);
  });

  it("rejects invalid port and invalid deployment mode", () => {
    expect(() => validateEnv({ PORT: "99999" })).toThrow();
    expect(() => validateEnv({ PORT: "0" })).toThrow();
    expect(() => validateEnv({ DATAGRIP_DEPLOYMENT_MODE: "multi-instance" })).toThrow();
  });
});

describe("Deployment Topology Validation", () => {
  it("accepts single and single-instance modes", () => {
    expect(SUPPORTED_DEPLOYMENT_TOPOLOGY).toBe("single-instance");
    expect(getDeploymentMode(undefined)).toBe("single-instance");
    expect(() => assertSupportedDeploymentTopology("single")).not.toThrow();
    expect(() => assertSupportedDeploymentTopology("single-instance")).not.toThrow();
  });

  it("fails closed for unsupported deployment topologies", () => {
    expect(() => assertSupportedDeploymentTopology("cluster")).toThrow(
      /Unsupported deployment topology/i,
    );
    expect(() => assertSupportedDeploymentTopology("multi-instance")).toThrow(
      /Unsupported deployment topology/i,
    );
  });
});
