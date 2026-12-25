import { connectionActionSchema, connectionConfigSchema } from "@datagrip/contracts";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { bootstrapOrValidateSession } from "../middleware/auth.middleware";
import { parseJsonBodyWithLimit } from "../middleware/security.middleware";
import {
  deleteSessionConnection,
  getSessionConnection,
  handleConnectionAction,
  listSessionConnections,
  updateSessionConnection,
} from "../services/connections.service";
import type { AppEnv } from "../types";

export async function postConnectionActionController(c: Context<AppEnv>) {
  const raw = await parseJsonBodyWithLimit(c.req.raw);
  const body = connectionActionSchema.parse(raw);

  // Disconnect requires an already authenticated session; connect/test may
  // bootstrap a brand-new server-side session when no cookie is present.
  const session = await bootstrapOrValidateSession(c);
  if (body.action === "disconnect" && session.isNew) {
    throw new HTTPException(401, {
      message: "Authentication required. Please establish a valid session.",
    });
  }

  const result = await handleConnectionAction(body, session.sessionId);
  return c.json(result);
}

export function listConnectionsController(c: Context<AppEnv>) {
  const sessionId = c.get("sessionId");
  if (!sessionId) {
    throw new HTTPException(401, { message: "Authentication required." });
  }
  const connections = listSessionConnections(sessionId);
  return c.json({ ok: true, connections });
}

export function getConnectionController(c: Context<AppEnv>) {
  const sessionId = c.get("sessionId");
  if (!sessionId) {
    throw new HTTPException(401, { message: "Authentication required." });
  }
  const id = c.req.param("id");
  if (!id) {
    throw new HTTPException(400, { message: "Connection id is required." });
  }
  const connection = getSessionConnection(id, sessionId);
  return c.json({ ok: true, connection });
}

export async function updateConnectionController(c: Context<AppEnv>) {
  const sessionId = c.get("sessionId");
  if (!sessionId) {
    throw new HTTPException(401, { message: "Authentication required." });
  }
  const id = c.req.param("id");
  if (!id) {
    throw new HTTPException(400, { message: "Connection id is required." });
  }
  const raw = await parseJsonBodyWithLimit(c.req.raw);
  const input = connectionConfigSchema.parse(raw);
  const result = await updateSessionConnection(id, input, sessionId);
  return c.json(result);
}

export async function deleteConnectionController(c: Context<AppEnv>) {
  const sessionId = c.get("sessionId");
  if (!sessionId) {
    throw new HTTPException(401, { message: "Authentication required." });
  }
  const id = c.req.param("id") ?? c.req.query("id");
  if (!id) {
    throw new HTTPException(400, { message: "Connection id is required." });
  }
  const result = await deleteSessionConnection(id, sessionId);
  return c.json(result);
}
