import { afterEach, describe, expect, it } from "bun:test";
import { createApp } from "../src/app";

const originalDeploymentMode = process.env.DATAGRIP_DEPLOYMENT_MODE;

afterEach(() => {
  if (originalDeploymentMode === undefined) {
    delete process.env.DATAGRIP_DEPLOYMENT_MODE;
  } else {
    process.env.DATAGRIP_DEPLOYMENT_MODE = originalDeploymentMode;
  }
});

describe("Hono Application & Health Endpoints", () => {
  it("initializes Hono app and serves GET /health", async () => {
    const app = createApp();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBeTruthy();

    const body = (await res.json()) as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(body.status).toBe("ok");
    expect(body.service).toBe("@datagrip/api");
    expect(body.runtime).toBe("bun");
    expect(typeof body.uptimeSeconds).toBe("number");
    expect(typeof body.timestamp).toBe("string");
  });

  it("preserves valid incoming X-Request-Id header", async () => {
    const app = createApp();
    const res = await app.request("/health", {
      headers: { "x-request-id": "req-test-12345" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBe("req-test-12345");
  });

  it("serves GET /health/ready with 200 when runtime is valid and exposes no secrets", async () => {
    process.env.DATAGRIP_DEPLOYMENT_MODE = "single-instance";
    const app = createApp();
    const res = await app.request("/health/ready");
    expect(res.status).toBe(200);

    const text = await res.text();
    expect(text).not.toContain("password");

    const body = JSON.parse(text) as {
      ok: boolean;
      status: string;
      deploymentMode: string;
      supportedTopology: string;
      checks: Record<string, { ok: boolean; detail: string }>;
      memoryStore: Record<string, number>;
    };
    expect(body.ok).toBe(true);
    expect(body.status).toBe("ready");
    expect(body.supportedTopology).toBe("distributed");
    expect(body.checks.environment.ok).toBe(true);
    expect(body.checks.topology.ok).toBe(true);
    expect(body.checks.drivers.ok).toBe(true);
    expect(body.checks.contracts.ok).toBe(true);
    expect(body.checks.redis.ok).toBe(true);
    expect(typeof body.memoryStore.pgPools).toBe("number");
  });

  it("returns 503 on GET /health/ready when deployment topology is invalid", async () => {
    process.env.DATAGRIP_DEPLOYMENT_MODE = "multi-instance";
    const app = createApp();
    const res = await app.request("/health/ready");
    expect(res.status).toBe(503);

    const body = (await res.json()) as {
      ok: boolean;
      status: string;
      checks: { topology: { ok: boolean }; environment: { ok: boolean } };
    };
    expect(body.ok).toBe(false);
    expect(body.status).toBe("not_ready");
    expect(body.checks.topology.ok).toBe(false);
    expect(body.checks.environment.ok).toBe(false);
  });

  it("returns structured 404 for unknown routes", async () => {
    const app = createApp();
    const res = await app.request("/non-existent");
    expect(res.status).toBe(404);
    const body = (await res.json()) as { ok: boolean; error: string; requestId: string };
    expect(body.ok).toBe(false);
    expect(body.error).toContain("Route not found");
    expect(body.requestId).toBeTruthy();
  });

  it("sanitizes credentials in centralized error handler", async () => {
    const app = createApp();
    app.get("/boom", () => {
      throw new Error("Connection failed for postgresql://admin:topsecret@db.internal:5432/app");
    });

    const res = await app.request("/boom");
    expect(res.status).toBe(500);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).not.toContain("topsecret");
    expect(body.error).toContain("postgresql://***:***@db.internal:5432/app");
  });

  it("applies configured CORS headers for allowed origins and blocks unknown origins", async () => {
    const app = createApp({ corsOrigins: ["http://localhost:3000"] });

    const allowedRes = await app.request("/health", {
      headers: { Origin: "http://localhost:3000" },
    });
    expect(allowedRes.headers.get("access-control-allow-origin")).toBe(
      "http://localhost:3000",
    );

    const blockedRes = await app.request("/health", {
      headers: { Origin: "https://evil.example.com" },
    });
    expect(blockedRes.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("supports multiple explicit origins, rejects programmatic wildcards, and supports same-origin vs dedicated API domain", async () => {
    const app = createApp({
      corsOrigins: ["https://app.example.com", "https://admin.example.com", "*"],
    });

    const multiRes = await app.request("/health", {
      headers: { Origin: "https://admin.example.com" },
    });
    expect(multiRes.headers.get("access-control-allow-origin")).toBe(
      "https://admin.example.com",
    );
    expect(multiRes.headers.get("access-control-allow-credentials")).toBe("true");

    const wildcardRejected = await app.request("/health", {
      headers: { Origin: "https://unlisted.example.com" },
    });
    expect(wildcardRejected.headers.get("access-control-allow-origin")).toBeNull();

    // Dedicated API-domain preflight & credentialed request
    const apiDomainPreflight = await app.request("/api/auth/session", {
      method: "OPTIONS",
      headers: {
        Origin: "https://app.example.com",
        Host: "api.example.com",
        "Access-Control-Request-Method": "POST",
      },
    });
    expect(apiDomainPreflight.status).toBe(204);
    expect(apiDomainPreflight.headers.get("access-control-allow-origin")).toBe(
      "https://app.example.com",
    );
    expect(apiDomainPreflight.headers.get("access-control-allow-credentials")).toBe(
      "true",
    );
  });
});
