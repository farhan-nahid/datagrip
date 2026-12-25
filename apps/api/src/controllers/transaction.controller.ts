import { transactionRequestSchema } from "@datagrip/contracts";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { parseJsonBodyWithLimit } from "../middleware/security.middleware";
import { getTransactionStatus, handleTransaction } from "../services/transaction.service";
import type { AppEnv } from "../types";

export async function transactionController(c: Context<AppEnv>) {
  const sessionId = c.get("sessionId");
  if (!sessionId) {
    throw new HTTPException(401, { message: "Authentication required." });
  }
  const raw = await parseJsonBodyWithLimit(c.req.raw);
  const body = transactionRequestSchema.parse(raw);
  const result = await handleTransaction(body, sessionId);
  return c.json(result);
}

export function getTransactionStatusController(c: Context<AppEnv>) {
  const sessionId = c.get("sessionId");
  if (!sessionId) {
    throw new HTTPException(401, { message: "Authentication required." });
  }
  const transactionId = c.req.param("id");
  if (!transactionId) {
    throw new HTTPException(400, { message: "Transaction id is required." });
  }
  const result = getTransactionStatus(transactionId, sessionId);
  return c.json(result);
}
