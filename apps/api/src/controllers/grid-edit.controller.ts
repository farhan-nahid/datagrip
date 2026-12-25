import { gridEditRequestSchema } from "@datagrip/contracts";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { parseJsonBodyWithLimit } from "../middleware/security.middleware";
import { applyGridEdits } from "../services/grid-edit.service";
import type { AppEnv } from "../types";

export async function gridEditController(c: Context<AppEnv>) {
  const sessionId = c.get("sessionId");
  if (!sessionId) {
    throw new HTTPException(401, { message: "Authentication required." });
  }
  const raw = await parseJsonBodyWithLimit(c.req.raw);
  const body = gridEditRequestSchema.parse(raw);
  const result = await applyGridEdits(body, sessionId);
  return c.json(result);
}
