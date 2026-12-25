import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiClientError,
  apiRequest,
  buildApiUrl,
  ensureApiSession,
  getApiBaseUrl,
  parseApiResponse,
} from "../lib/api/client";

const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;
const originalNodeEnv = process.env.NODE_ENV;

afterEach(() => {
  vi.restoreAllMocks();
  if (originalApiUrl === undefined) {
    delete process.env.NEXT_PUBLIC_API_URL;
  } else {
    process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
  }
  (process.env as Record<string, string | undefined>).NODE_ENV = originalNodeEnv;
});

describe("Centralized Frontend API Client", () => {
  it("defaults to relative paths in non-production when NEXT_PUBLIC_API_URL is unset", () => {
    delete process.env.NEXT_PUBLIC_API_URL;
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
    expect(getApiBaseUrl()).toBe("");
    expect(buildApiUrl("/api/db/query")).toBe("/api/db/query");
  });

  it("requires NEXT_PUBLIC_API_URL in production and rejects invalid URLs", () => {
    delete process.env.NEXT_PUBLIC_API_URL;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    expect(() => getApiBaseUrl()).toThrow(/NEXT_PUBLIC_API_URL is required/i);

    process.env.NEXT_PUBLIC_API_URL = "ftp://invalid.example.com";
    expect(() => getApiBaseUrl()).toThrow(/Invalid NEXT_PUBLIC_API_URL protocol/i);

    process.env.NEXT_PUBLIC_API_URL = "/api";
    expect(() => getApiBaseUrl()).toThrow(/Invalid NEXT_PUBLIC_API_URL/i);
  });

  it("supports explicit same-origin proxy configuration in production", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.NEXT_PUBLIC_API_URL = "/";
    expect(getApiBaseUrl()).toBe("");
    expect(buildApiUrl("/api/db/query")).toBe("/api/db/query");

    process.env.NEXT_PUBLIC_API_URL = "same-origin";
    expect(getApiBaseUrl()).toBe("");
    expect(buildApiUrl("/api/auth/session")).toBe("/api/auth/session");
  });

  it("prefixes NEXT_PUBLIC_API_URL and strips trailing slashes when configured", () => {
    process.env.NEXT_PUBLIC_API_URL = "http://127.0.0.1:4000/";
    expect(getApiBaseUrl()).toBe("http://127.0.0.1:4000");
    expect(buildApiUrl("/api/db/query")).toBe("http://127.0.0.1:4000/api/db/query");
  });

  it("deduplicates concurrent ensureApiSession calls and retries 401 once without looping", async () => {
    process.env.NEXT_PUBLIC_API_URL = "http://127.0.0.1:4000";
    let authCalls = 0;
    let queryCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/auth/session")) {
          authCalls += 1;
          await new Promise((r) => setTimeout(r, 10));
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        queryCalls += 1;
        return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), {
          status: 401,
        });
      }),
    );

    const [a, b] = await Promise.all([ensureApiSession(), ensureApiSession()]);
    expect(a).toBe(true);
    expect(b).toBe(true);
    expect(authCalls).toBe(1);

    const res = await apiRequest("/api/db/query", { method: "POST", body: "{}" });
    expect(res.status).toBe(401);
    expect(queryCalls).toBe(2); // initial + 1 retry max
  });

  it("parses ok responses and throws ApiClientError on failure", async () => {
    const okRes = new Response(JSON.stringify({ ok: true, value: 42 }), { status: 200 });
    const parsed = await parseApiResponse<{ ok: true; value: number }>(okRes, "Fallback");
    expect(parsed.value).toBe(42);

    const errRes = new Response(
      JSON.stringify({ ok: false, error: "Session expired", requestId: "req-1" }),
      { status: 401 },
    );
    await expect(parseApiResponse(errRes, "Fallback")).rejects.toThrow(ApiClientError);
  });
});
