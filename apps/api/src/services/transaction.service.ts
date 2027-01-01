import type { TransactionRequest } from "@datagrip/contracts";
import { HTTPException } from "hono/http-exception";
import {
  beginManagedTransaction,
  commitManagedTransaction,
  getConnectionConfig,
  getManagedTransactionStatus,
  rollbackManagedTransaction,
} from "../database";

export async function handleTransaction(body: TransactionRequest, sessionId: string) {
  if (body.action === "begin") {
    const config = getConnectionConfig(body.connectionId, sessionId);
    if (!config) {
      throw new HTTPException(404, {
        message: "Connection is not active on backend.",
      });
    }
    const res = await beginManagedTransaction({
      config,
      sessionId,
      database: body.database,
      schema: body.schema,
    });
    return { ok: true as const, ...res };
  }

  if (body.action === "commit") {
    await commitManagedTransaction(body.transactionId, sessionId);
    return { ok: true as const, status: "committed" as const };
  }

  await rollbackManagedTransaction(body.transactionId, sessionId);
  return { ok: true as const, status: "rolled_back" as const };
}

export function getTransactionStatus(transactionId: string, sessionId: string) {
  const status = getManagedTransactionStatus(transactionId, sessionId);
  if (!status) {
    throw new HTTPException(404, { message: "No active transaction found." });
  }
  return { ok: true as const, ...status };
}
