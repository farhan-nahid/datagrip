import type { Context } from "hono";
import {
  attachSessionCookie,
  clearSessionCookie,
  extractSessionToken,
} from "../middleware/auth.middleware";
import {
  revokeSession,
  rotateSession,
  validateSession,
} from "../services/session.service";
import type { AppEnv } from "../types";

export async function createOrRotateSessionController(c: Context<AppEnv>) {
  const existingToken = extractSessionToken(c);
  const session = await rotateSession(existingToken);
  attachSessionCookie(c, session.rawToken, session.expiresAt);
  return c.json({
    ok: true,
    authenticated: true,
    expiresAt: new Date(session.expiresAt).toISOString(),
    csrfToken: session.csrfToken,
  });
}

export async function getSessionStatusController(c: Context<AppEnv>) {
  const token = extractSessionToken(c);
  const session = await validateSession(token);
  if (!session) {
    if (token) {
      clearSessionCookie(c);
    }
    return c.json(
      {
        ok: false,
        authenticated: false,
        error: "Session is missing, expired, or revoked.",
        requestId: c.get("requestId"),
      },
      401,
    );
  }
  return c.json({
    ok: true,
    authenticated: true,
    expiresAt: new Date(session.expiresAt).toISOString(),
    csrfToken: session.csrfToken,
  });
}

export async function revokeSessionController(c: Context<AppEnv>) {
  const token = extractSessionToken(c);
  if (token) {
    await revokeSession(token);
  }
  clearSessionCookie(c);
  return c.json({
    ok: true,
    authenticated: false,
  });
}
