import { cancelQueryRequestSchema, queryRequestSchema } from "@datagrip/contracts";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { parseJsonBodyWithLimit } from "../middleware/security.middleware";
import { cancelQuery, runQuery } from "../services/query.service";
import type { AppEnv } from "../types";

export async function executeQueryController(c: Context<AppEnv>) {
  const sessionId = c.get("sessionId");
  if (!sessionId) {
    throw new HTTPException(401, { message: "Authentication required." });
  }
  const raw = await parseJsonBodyWithLimit(c.req.raw);
  const body = queryRequestSchema.parse(raw);
  const result = await runQuery(body, sessionId);
  return c.json(result);
}

export async function cancelQueryController(c: Context<AppEnv>) {
  const sessionId = c.get("sessionId");
  if (!sessionId) {
    throw new HTTPException(401, { message: "Authentication required." });
  }
  const raw = await parseJsonBodyWithLimit(c.req.raw);
  const body = cancelQueryRequestSchema.parse(raw);
  const result = await cancelQuery(body, sessionId);
  return c.json(result);
}
