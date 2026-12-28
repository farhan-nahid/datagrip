import { afterEach, describe, expect, it } from "bun:test";
import { Hono } from "hono";
import { resetEnvCache, validateEnv } from "../src/config/env";
import { isHttpsRequest } from "../src/middleware/auth.middleware";
import {
  clearRateLimitsForTest,
  rateLimitMiddleware,
} from "../src/middleware/rate-limit.middleware";
import { verifyCsrfOrigin } from "../src/middleware/security.middleware";
import type { AppEnv } from "../src/types";
import {
  isVerifiedTrustedProxy,
  parseAndNormalizeIp,
  resolveClientIp,
  resolveTrustedForwardedProto,
} from "../src/utils/proxy-trust";

const originalTrustProxy = process.env.DATAGRIP_TRUST_PROXY;
const originalTrustedProxies = process.env.DATAGRIP_TRUSTED_PROXIES;

afterEach(() => {
  clearRateLimitsForTest();
  resetEnvCache();
  if (originalTrustProxy === undefined) {
    delete process.env.DATAGRIP_TRUST_PROXY;
  } else {
    process.env.DATAGRIP_TRUST_PROXY = originalTrustProxy;
  }
  if (originalTrustedProxies === undefined) {
    delete process.env.DATAGRIP_TRUSTED_PROXIES;
  } else {
    process.env.DATAGRIP_TRUSTED_PROXIES = originalTrustedProxies;
  }
});

describe("Proxy Trust & Client IP Security", () => {
  it("ignores X-Forwarded-For and X-Real-IP during direct API access when trust proxy is disabled", () => {
    process.env.DATAGRIP_TRUST_PROXY = "false";
    process.env.DATAGRIP_TRUSTED_PROXIES = "127.0.0.1,::1";

    const headers = new Headers({
      "x-forwarded-for": "203.0.113.99",
      "x-real-ip": "203.0.113.100",
    });

    expect(resolveClientIp(headers, "198.51.100.42")).toBe("198.51.100.42");
    expect(resolveClientIp(headers, undefined)).toBe("127.0.0.1");
  });

  it("never trusts forwarded headers from an untrusted proxy even when DATAGRIP_TRUST_PROXY=true", () => {
    process.env.DATAGRIP_TRUST_PROXY = "true";
    process.env.DATAGRIP_TRUSTED_PROXIES = "127.0.0.1,10.0.0.0/8";

    const headers = new Headers({
      "x-forwarded-for": "1.2.3.4",
      "x-real-ip": "5.6.7.8",
    });

    // Immediate peer 8.8.8.8 is NOT in DATAGRIP_TRUSTED_PROXIES
    expect(isVerifiedTrustedProxy("8.8.8.8")).toBe(false);
    expect(resolveClientIp(headers, "8.8.8.8")).toBe("8.8.8.8");

    // Missing immediate peer address must also fail closed (never trust headers)
    expect(isVerifiedTrustedProxy(undefined)).toBe(false);
    expect(resolveClientIp(headers, undefined)).toBe("127.0.0.1");
  });

  it("accepts IPv4, IPv6, CIDR, and IPv4-mapped IPv6 trusted proxies", () => {
    process.env.DATAGRIP_TRUST_PROXY = "true";
    process.env.DATAGRIP_TRUSTED_PROXIES = "172.16.0.0/12,::1,fd00::/8";

    expect(isVerifiedTrustedProxy("172.18.0.5")).toBe(true);
    expect(isVerifiedTrustedProxy("::ffff:172.18.0.5")).toBe(true);
    expect(isVerifiedTrustedProxy("::1")).toBe(true);
    expect(isVerifiedTrustedProxy("fd12:3456::1")).toBe(true);
    expect(isVerifiedTrustedProxy("192.168.1.10")).toBe(false);
  });

  it("parses multi-hop X-Forwarded-For chains right-to-left and defeats spoofed leftmost IPs", () => {
    process.env.DATAGRIP_TRUST_PROXY = "true";
    process.env.DATAGRIP_TRUSTED_PROXIES = "127.0.0.1,10.0.0.0/8";

    // Spoofed leftmost IP "1.1.1.1", real client "203.0.113.50", trusted internal hop "10.0.0.2"
    const headers = new Headers({
      "x-forwarded-for": "1.1.1.1, 203.0.113.50, 10.0.0.2",
    });
    expect(resolveClientIp(headers, "127.0.0.1")).toBe("203.0.113.50");

    // IPv6 client through trusted IPv6 proxy
    process.env.DATAGRIP_TRUSTED_PROXIES = "::1,fd00::/8";
    const v6Headers = new Headers({
      "x-forwarded-for": "2001:db8::42, fd00::10",
    });
    expect(parseAndNormalizeIp("2001:db8::42")).toBe("2001:db8:0:0:0:0:0:42");
    expect(resolveClientIp(v6Headers, "::1")).toBe("2001:db8:0:0:0:0:0:42");
  });

  it("rejects malformed X-Forwarded-For and X-Real-IP values safely", () => {
    process.env.DATAGRIP_TRUST_PROXY = "true";
    process.env.DATAGRIP_TRUSTED_PROXIES = "127.0.0.1";

    const malformedChain = new Headers({
      "x-forwarded-for": "203.0.113.10, not-an-ip",
    });
    expect(resolveClientIp(malformedChain, "127.0.0.1")).toBe("127.0.0.1");

    const portSuffixed = new Headers({
      "x-forwarded-for": "203.0.113.10:8080",
    });
    expect(resolveClientIp(portSuffixed, "127.0.0.1")).toBe("127.0.0.1");

    const badRealIp = new Headers({
      "x-real-ip": "127.0.0.1%eth0",
    });
    expect(resolveClientIp(badRealIp, "127.0.0.1")).toBe("127.0.0.1");
  });

  it("prevents spoofed X-Forwarded-For from bypassing IP rate limiting", async () => {
    process.env.DATAGRIP_TRUST_PROXY = "true";
    process.env.DATAGRIP_TRUSTED_PROXIES = "10.0.0.1";

    const app = new Hono<AppEnv>();
    app.use(
      "/test",
      rateLimitMiddleware({ bucket: "proxy-test", maxRequests: 2, windowMs: 60_000 }),
    );
    app.get("/test", (c) => c.json({ ok: true }));

    // Direct untrusted client 198.51.100.77 tries to rotate X-Forwarded-For on every request
    for (let i = 0; i < 2; i += 1) {
      const res = await app.fetch(
        new Request("http://localhost:4000/test", {
          headers: { "x-forwarded-for": `203.0.113.${i + 1}` },
        }),
        { remoteAddress: "198.51.100.77" },
      );
      expect(res.status).toBe(200);
    }

    // 3rd request from same untrusted peer is rate-limited despite spoofed XFF
    const blocked = await app.fetch(
      new Request("http://localhost:4000/test", {
        headers: { "x-forwarded-for": "203.0.113.99" },
      }),
      { remoteAddress: "198.51.100.77" },
    );
    expect(blocked.status).toBe(429);
  });

  it("only trusts X-Forwarded-Proto from a verified proxy for CSRF and HTTPS detection", () => {
    process.env.DATAGRIP_TRUST_PROXY = "true";
    process.env.DATAGRIP_TRUSTED_PROXIES = "10.0.0.1";

    const req = new Request("http://app.example.com/api/db/query", {
      method: "POST",
      headers: {
        Host: "app.example.com",
        Origin: "https://app.example.com",
        "X-Forwarded-Proto": "https",
      },
    });

    // Untrusted peer spoofing X-Forwarded-Proto: https must be rejected by CSRF
    expect(resolveTrustedForwardedProto(req.headers, "198.51.100.5")).toBeNull();
    expect(isHttpsRequest(req, "198.51.100.5")).toBe(false);
    expect(() =>
      verifyCsrfOrigin(req, ["http://localhost:3000"], "198.51.100.5"),
    ).toThrow();

    // Verified trusted proxy 10.0.0.1 is honored
    expect(resolveTrustedForwardedProto(req.headers, "10.0.0.1")).toBe("https:");
    expect(isHttpsRequest(req, "10.0.0.1")).toBe(true);
    expect(() =>
      verifyCsrfOrigin(req, ["http://localhost:3000"], "10.0.0.1"),
    ).not.toThrow();

    // Malformed X-Forwarded-Proto from trusted proxy is rejected
    const badProtoHeaders = new Headers({ "x-forwarded-proto": "javascript" });
    expect(resolveTrustedForwardedProto(badProtoHeaders, "10.0.0.1")).toBeNull();
  });

  it("rejects spoofed headers from unrelated internal containers when only the proxy IP is trusted", () => {
    process.env.DATAGRIP_TRUST_PROXY = "true";
    process.env.DATAGRIP_TRUSTED_PROXIES = "127.0.0.1,::1,172.30.0.10";

    const spoofedHeaders = new Headers({
      "x-forwarded-for": "203.0.113.200",
      "x-real-ip": "203.0.113.201",
      "x-forwarded-proto": "https",
    });

    // Dedicated Nginx proxy IP is trusted
    expect(isVerifiedTrustedProxy("172.30.0.10")).toBe(true);
    expect(resolveClientIp(spoofedHeaders, "172.30.0.10")).toBe("203.0.113.200");
    expect(resolveTrustedForwardedProto(spoofedHeaders, "172.30.0.10")).toBe("https:");

    // Unrelated internal containers on the same subnet or other private networks are NOT trusted
    for (const internalPeer of ["172.30.0.20", "172.30.0.99", "172.18.0.5", "10.0.0.8", "192.168.1.50"]) {
      expect(isVerifiedTrustedProxy(internalPeer)).toBe(false);
      expect(resolveClientIp(spoofedHeaders, internalPeer)).toBe(internalPeer);
      expect(resolveTrustedForwardedProto(spoofedHeaders, internalPeer)).toBeNull();
    }
  });

  it("rejects invalid DATAGRIP_TRUSTED_PROXIES entries in env validation", () => {
    expect(() =>
      validateEnv({
        DATAGRIP_TRUSTED_PROXIES: "127.0.0.1,not-a-valid-ip",
      }),
    ).toThrow(/DATAGRIP_TRUSTED_PROXIES/);

    expect(() =>
      validateEnv({
        DATAGRIP_TRUST_PROXY: "true",
        DATAGRIP_TRUSTED_PROXIES: "   ",
      }),
    ).toThrow(/DATAGRIP_TRUSTED_PROXIES/);
  });

  it("handles trusted external reverse proxy (e.g. Cloudflare Tunnel) with multi-hop IPv4/IPv6 and forged X-Real-IP", () => {
    process.env.DATAGRIP_TRUST_PROXY = "true";
    process.env.DATAGRIP_TRUSTED_PROXIES = "172.30.0.10,198.41.128.0/17,2400:cb00::/32";

    // Trusted external proxy chain: forged client XFF, real client IPv4, Cloudflare edge, Nginx
    const headers = new Headers({
      "x-forwarded-for": "1.2.3.4, 203.0.113.77, 198.41.130.5",
      "x-real-ip": "9.9.9.9",
      "x-forwarded-proto": "https",
    });
    expect(resolveClientIp(headers, "172.30.0.10")).toBe("203.0.113.77");
    expect(resolveTrustedForwardedProto(headers, "172.30.0.10")).toBe("https:");

    // Trusted external proxy chain with IPv6 client and IPv6 Cloudflare hop
    const v6Headers = new Headers({
      "x-forwarded-for": "2001:db8:abcd::1, 2400:cb00::1234",
      "x-real-ip": "192.0.2.1",
    });
    expect(resolveClientIp(v6Headers, "172.30.0.10")).toBe("2001:db8:abcd:0:0:0:0:1");

    // Forged X-Real-IP when X-Forwarded-For is absent from an untrusted peer
    const forgedRealIp = new Headers({
      "x-real-ip": "203.0.113.1",
      "x-forwarded-proto": "https",
    });
    expect(resolveClientIp(forgedRealIp, "198.51.100.88")).toBe("198.51.100.88");
    expect(resolveTrustedForwardedProto(forgedRealIp, "198.51.100.88")).toBeNull();
  });
});
