import type { MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { getEnv } from "../config/env";
import type { AppEnv } from "../types";

export const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

export function securityHeadersMiddleware(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("X-Frame-Options", "DENY");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (c.req.path.startsWith("/api/")) {
      c.header("Cache-Control", "no-store");
    }
  };
}

export function verifyCsrfOrigin(
  request: Request,
  allowedOrigins: string[] = getEnv().corsOrigins,
): void {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");

  if (!host || host.length > 255 || /[\s,]/.test(host)) {
    throw new HTTPException(403, { message: "Missing or invalid Host header." });
  }
  if (!origin) {
    throw new HTTPException(403, {
      message: "Missing Origin header for mutation request.",
    });
  }
  if (origin === "null" || /[\s,]/.test(origin) || origin.length > 2048) {
    throw new HTTPException(403, { message: "Untrusted Origin header." });
  }

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    throw new HTTPException(403, { message: "Invalid Origin header." });
  }
  if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") {
    throw new HTTPException(403, { message: "Invalid Origin scheme." });
  }
  if (originUrl.username || originUrl.password) {
    throw new HTTPException(403, { message: "Untrusted Origin header." });
  }
  if (originUrl.pathname !== "/" || originUrl.search || originUrl.hash) {
    throw new HTTPException(403, { message: "Untrusted Origin header." });
  }

  const trustProxy = process.env.DATAGRIP_TRUST_PROXY?.trim().toLowerCase() === "true";
  const forwardedProto = trustProxy
    ? request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase()
    : undefined;
  let requestProtocol: string;
  try {
    requestProtocol = forwardedProto
      ? `${forwardedProto}:`
      : new URL(request.url).protocol;
  } catch {
    throw new HTTPException(403, { message: "Invalid request URL." });
  }
  if (requestProtocol !== "http:" && requestProtocol !== "https:") {
    throw new HTTPException(403, { message: "Invalid request protocol." });
  }

  const hostUrl = (() => {
    try {
      return new URL(`${requestProtocol}//${host.trim()}`);
    } catch {
      throw new HTTPException(403, { message: "Invalid Host header." });
    }
  })();

  const isSameOrigin =
    originUrl.protocol === requestProtocol &&
    originUrl.host.toLowerCase() === hostUrl.host.toLowerCase();

  const normalizedOrigin = `${originUrl.protocol}//${originUrl.host.toLowerCase()}`;
  const isAllowedCorsOrigin = allowedOrigins.some(
    (allowed) => allowed.trim().toLowerCase() === normalizedOrigin,
  );

  if (!isSameOrigin && !isAllowedCorsOrigin) {
    throw new HTTPException(403, {
      message: "Cross-origin request blocked by CSRF policy.",
    });
  }

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite) {
    const allowedFetchSite =
      fetchSite === "same-origin" ||
      fetchSite === "none" ||
      (fetchSite === "same-site" && isAllowedCorsOrigin);
    if (!allowedFetchSite) {
      throw new HTTPException(403, {
        message: "Cross-site request blocked by CSRF policy.",
      });
    }
  }
}

export function csrfProtectionMiddleware(
  allowedOrigins?: string[],
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const method = c.req.method.toUpperCase();
    if (
      method === "POST" ||
      method === "PUT" ||
      method === "PATCH" ||
      method === "DELETE"
    ) {
      // Cookie-authenticated or browser-originated mutations must pass Origin verification.
      const hasCookie = Boolean(c.req.header("cookie"));
      const hasBearer = Boolean(c.req.header("authorization")?.startsWith("Bearer "));
      if (hasCookie || !hasBearer) {
        verifyCsrfOrigin(c.req.raw, allowedOrigins);
      }
    }
    await next();
  };
}

export function bodySizeLimitMiddleware(
  maxBytes: number = MAX_BODY_BYTES,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const contentLength = c.req.header("content-length");
    if (contentLength !== undefined) {
      const length = Number(contentLength);
      if (!Number.isFinite(length) || length < 0) {
        throw new HTTPException(400, { message: "Invalid Content-Length header." });
      }
      if (length > maxBytes) {
        throw new HTTPException(413, {
          message: "Request body exceeds maximum allowed size (2 MB).",
        });
      }
    }
    await next();
  };
}

export async function parseJsonBodyWithLimit<T>(
  request: Request,
  maxBytes: number = MAX_BODY_BYTES,
): Promise<T> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const length = Number(contentLength);
    if (!Number.isFinite(length) || length < 0) {
      throw new HTTPException(400, { message: "Invalid Content-Length header." });
    }
    if (length > maxBytes) {
      throw new HTTPException(413, {
        message: "Request body exceeds maximum allowed size (2 MB).",
      });
    }
  }
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    throw new HTTPException(413, {
      message: "Request body exceeds maximum allowed size (2 MB).",
    });
  }
  if (!text.trim()) {
    throw new HTTPException(400, { message: "Request body is required." });
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HTTPException(400, { message: "Invalid JSON request body." });
  }
}
