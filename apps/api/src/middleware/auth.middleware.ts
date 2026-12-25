import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import {
  createSession,
  SESSION_COOKIE_NAME,
  validateSession,
} from "../services/session.service";
import type { AppEnv } from "../types";

export function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto) {
    return forwardedProto === "https";
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return process.env.NODE_ENV === "production";
  }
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
  sessionId: string,
  expiresAt: number,
): void {
  setCookie(c, SESSION_COOKIE_NAME, sessionId, {
    httpOnly: true,
    sameSite: "Strict",
    path: "/",
    secure: isHttpsRequest(c.req.raw),
    maxAge: Math.max(1, Math.floor((expiresAt - Date.now()) / 1000)),
  });
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE_NAME, {
    path: "/",
    httpOnly: true,
    sameSite: "Strict",
    secure: isHttpsRequest(c.req.raw),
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
    const session = validateSession(token);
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
export function bootstrapOrValidateSession(c: Context<AppEnv>): {
  sessionId: string;
  csrfToken: string;
  expiresAt: number;
  isNew: boolean;
} {
  const token = extractSessionToken(c);
  if (token) {
    const session = validateSession(token);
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
  const created = createSession();
  c.set("sessionId", created.sessionId);
  c.set("csrfToken", created.csrfToken);
  attachSessionCookie(c, created.sessionId, created.expiresAt);
  return {
    sessionId: created.sessionId,
    csrfToken: created.csrfToken,
    expiresAt: created.expiresAt,
    isNew: true,
  };
}
