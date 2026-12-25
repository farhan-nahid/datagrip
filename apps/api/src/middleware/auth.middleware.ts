import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import {
  createSession,
  SESSION_COOKIE_NAME,
  validateSession,
} from "../services/session.service";
import type { AppEnv } from "../types";

export function isTrustedProxyEnabled(): boolean {
  return process.env.DATAGRIP_TRUST_PROXY?.trim().toLowerCase() === "true";
}

export function isHttpsRequest(request: Request): boolean {
  if (isTrustedProxyEnabled()) {
    const forwardedProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    if (forwardedProto) {
      return forwardedProto === "https";
    }
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

function getCookieSameSite(): "Strict" | "Lax" | "None" {
  const raw = process.env.DATAGRIP_COOKIE_SAME_SITE?.trim();
  if (raw === "Lax" || raw === "None" || raw === "Strict") {
    return raw;
  }
  return "Strict";
}

function getCookieDomain(): string | undefined {
  const domain = process.env.DATAGRIP_COOKIE_DOMAIN?.trim();
  return domain || undefined;
}

export function extractSessionToken(c: Context<AppEnv>): string | undefined {
  const cookieToken = getCookie(c, SESSION_COOKIE_NAME);
  if (cookieToken) {
    return cookieToken;
  }
  const authHeader = c.req.header("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice("Bearer ".length).trim();
    if (token) return token;
  }
  return undefined;
}

export function attachSessionCookie(
  c: Context<AppEnv>,
  rawToken: string,
  expiresAt: number,
): void {
  const sameSite = getCookieSameSite();
  const domain = getCookieDomain();
  const secure = sameSite === "None" ? true : isHttpsRequest(c.req.raw);
  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite,
    path: "/",
    secure,
    ...(domain ? { domain } : {}),
    maxAge: Math.max(1, Math.floor((expiresAt - Date.now()) / 1000)),
  });
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  const sameSite = getCookieSameSite();
  const domain = getCookieDomain();
  const secure = sameSite === "None" ? true : isHttpsRequest(c.req.raw);
  deleteCookie(c, SESSION_COOKIE_NAME, {
    path: "/",
    httpOnly: true,
    sameSite,
    secure,
    ...(domain ? { domain } : {}),
  });
}

/**
 * Requires an active, valid, non-expired, non-revoked server-side session.
 * Rejects missing, forged, expired, or revoked tokens with 401 Unauthorized.
 */
export function requireSessionMiddleware(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const token = extractSessionToken(c);
    if (!token) {
      throw new HTTPException(401, {
        message: "Authentication required. Please establish a valid session.",
      });
    }
    const session = await validateSession(token);
    if (!session) {
      clearSessionCookie(c);
      throw new HTTPException(401, {
        message: "Session is invalid, expired, or revoked.",
      });
    }
    c.set("sessionId", session.sessionId);
    c.set("csrfToken", session.csrfToken);
    await next();
  };
}

/**
 * Validates an existing session if a token is provided (rejecting forged/expired
 * tokens with 401), or issues a fresh server-generated session when no token is
 * present. Used for initial connection bootstrap compatibility.
 */
export async function bootstrapOrValidateSession(c: Context<AppEnv>): Promise<{
  sessionId: string;
  csrfToken: string;
  expiresAt: number;
  isNew: boolean;
}> {
  const token = extractSessionToken(c);
  if (token) {
    const session = await validateSession(token);
    if (!session) {
      clearSessionCookie(c);
      throw new HTTPException(401, {
        message: "Session is invalid, expired, or revoked.",
      });
    }
    c.set("sessionId", session.sessionId);
    c.set("csrfToken", session.csrfToken);
    return {
      sessionId: session.sessionId,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      isNew: false,
    };
  }
  const created = await createSession();
  c.set("sessionId", created.sessionId);
  c.set("csrfToken", created.csrfToken);
  attachSessionCookie(c, created.rawToken, created.expiresAt);
  return {
    sessionId: created.sessionId,
    csrfToken: created.csrfToken,
    expiresAt: created.expiresAt,
    isNew: true,
  };
}
