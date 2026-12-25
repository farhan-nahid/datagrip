import { discoverRequestSchema } from "@datagrip/contracts";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { parseJsonBodyWithLimit } from "../middleware/security.middleware";
import { executeDiscovery } from "../services/discover.service";
import type { AppEnv } from "../types";

export async function discoverController(c: Context<AppEnv>) {
  const sessionId = c.get("sessionId");
  if (!sessionId) {
    throw new HTTPException(401, { message: "Authentication required." });
  }
  const raw = await parseJsonBodyWithLimit(c.req.raw);
  const body = discoverRequestSchema.parse(raw);
  const result = await executeDiscovery(body, sessionId);
  return c.json(result);
}
