import { afterEach, describe, expect, it } from "vitest";
import {
  ApiClientError,
  buildApiUrl,
  getApiBaseUrl,
  parseApiResponse,
} from "../lib/api/client";

const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;

afterEach(() => {
  if (originalApiUrl === undefined) {
    delete process.env.NEXT_PUBLIC_API_URL;
  } else {
    process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
  }
});

describe("Centralized Frontend API Client", () => {
  it("defaults to relative paths when NEXT_PUBLIC_API_URL is unset", () => {
    delete process.env.NEXT_PUBLIC_API_URL;
    expect(getApiBaseUrl()).toBe("");
    expect(buildApiUrl("/api/db/query")).toBe("/api/db/query");
  });

  it("prefixes NEXT_PUBLIC_API_URL and strips trailing slashes when configured", () => {
    process.env.NEXT_PUBLIC_API_URL = "http://127.0.0.1:4000/";
    expect(getApiBaseUrl()).toBe("http://127.0.0.1:4000");
    expect(buildApiUrl("/api/db/query")).toBe("http://127.0.0.1:4000/api/db/query");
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
