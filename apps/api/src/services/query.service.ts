import type { CancelQueryRequest, QueryRequest } from "@datagrip/contracts";
import { HTTPException } from "hono/http-exception";
import {
  cancelActiveQuery,
  executeManagedQuery,
  getConnectionConfig,
  resolveQueryTimeoutMs,
} from "../database";
import { sanitizeDbError } from "../utils/error-sanitizer";

export async function runQuery(body: QueryRequest, sessionId: string) {
  const config = getConnectionConfig(body.connectionId, sessionId);
  if (!config) {
    throw new HTTPException(404, {
      message: "Connection is not active on backend. Please reconnect.",
    });
  }

  const result = await executeManagedQuery({
    config,
    sessionId,
    database: body.database,
    schema: body.schema,
    sql: body.sql,
    executionId: body.executionId,
    transactionId: body.transactionId,
    timeoutMs: resolveQueryTimeoutMs(body.timeoutMs),
    limit: body.limit,
    offset: body.offset,
  });

  return { ok: true as const, result };
}

export async function cancelQuery(body: CancelQueryRequest, sessionId: string) {
  const res = await cancelActiveQuery(body.executionId, sessionId);
  return {
    ...res,
    message: res.ok ? res.message : sanitizeDbError(res.message),
  };
}
