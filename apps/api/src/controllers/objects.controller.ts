import { objectsRequestSchema } from "@datagrip/contracts";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { parseJsonBodyWithLimit } from "../middleware/security.middleware";
import { handleDatabaseObjectOperation } from "../services/objects.service";
import type { AppEnv } from "../types";

export async function objectsController(c: Context<AppEnv>) {
  const sessionId = c.get("sessionId");
  if (!sessionId) {
    throw new HTTPException(401, { message: "Authentication required." });
  }
  const raw = await parseJsonBodyWithLimit(c.req.raw);
  const body = objectsRequestSchema.parse(raw);
  const result = await handleDatabaseObjectOperation(body, sessionId);
  return c.json(result);
}
