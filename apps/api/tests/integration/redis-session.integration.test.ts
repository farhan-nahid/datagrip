import { afterAll, describe, expect, it } from "bun:test";
import { createApp } from "../../src/app";
import { closeRedisClient } from "../../src/services/redis.service";

const REDIS_URL = process.env.REDIS_URL?.trim();
const ORIGIN = "http://localhost:3000";
const HOST = "localhost:4000";

function extractCookie(res: Response): string {
  const header = res.headers.get("set-cookie") ?? "";
  const match = header.match(/datagrip_session=([^;]+)/);
  if (!match) throw new Error("Missing datagrip_session cookie");
  return match[1];
}

afterAll(async () => {
  await closeRedisClient();
});

describe("Redis Distributed Session & Multi-Replica Integration", () => {
  it("shares sessions across independent Hono app instances and revokes across replicas", async () => {
    if (!REDIS_URL) {
      // Skip only when REDIS_URL is not provided in local non-Redis runs;
      // CI and Docker Redis verification always set REDIS_URL.
      return;
    }

    const replica1 = createApp();
    const replica2 = createApp();

    // 1. Create session on replica 1
    const created = await replica1.request("/api/auth/session", {
      method: "POST",
      headers: { Origin: ORIGIN, Host: HOST },
    });
    expect(created.status).toBe(200);
    const token = extractCookie(created);

    // 2. Validate session on replica 2 (simulating load-balanced request / restart)
    const checkOnReplica2 = await replica2.request("/api/auth/session", {
      headers: { Cookie: `datagrip_session=${token}` },
    });
    expect(checkOnReplica2.status).toBe(200);

    // 3. Readiness on replica 2 reports Redis healthy
    const readyRes = await replica2.request("/health/ready");
    expect(readyRes.status).toBe(200);
    const readyBody = (await readyRes.json()) as {
      checks: { redis: { ok: boolean } };
    };
    expect(readyBody.checks.redis.ok).toBe(true);

    // 4. Revoke on replica 2 -> immediately invalid on replica 1
    const revokeRes = await replica2.request("/api/auth/session", {
      method: "DELETE",
      headers: {
        Origin: ORIGIN,
        Host: HOST,
        Cookie: `datagrip_session=${token}`,
      },
    });
    expect(revokeRes.status).toBe(200);

    const checkOnReplica1 = await replica1.request("/api/auth/session", {
      headers: { Cookie: `datagrip_session=${token}` },
    });
    expect(checkOnReplica1.status).toBe(401);
  });
});
