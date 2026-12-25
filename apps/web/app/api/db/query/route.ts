import { queryRequestSchema } from "@datagrip/contracts";
import { NextResponse } from "next/server";
import {
  getApiErrorStatus,
  getOrCreateSessionId,
  parseJsonWithLimit,
  sanitizeDbError,
  verifyCsrfOrigin,
} from "@/lib/database/api-security";
import { getConnectionConfig } from "@/lib/database/connection-manager";
import {
  executeManagedQuery,
  resolveQueryTimeoutMs,
} from "@/lib/database/execution-manager";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    verifyCsrfOrigin(request);
    const { sessionId } = await getOrCreateSessionId();
    const raw = await parseJsonWithLimit(request);
    const body = queryRequestSchema.parse(raw);

    const config = getConnectionConfig(body.connectionId, sessionId);
    if (!config) {
      return NextResponse.json(
        { ok: false, error: "Connection is not active on backend. Please reconnect." },
        { status: 404 },
      );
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

    return NextResponse.json({ ok: true, result });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: sanitizeDbError(error) },
      { status: getApiErrorStatus(error) },
    );
  }
}
