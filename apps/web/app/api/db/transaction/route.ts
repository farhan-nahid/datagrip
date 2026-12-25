import { transactionRequestSchema } from "@datagrip/contracts";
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
  beginManagedTransaction,
  commitManagedTransaction,
  rollbackManagedTransaction,
} from "@/lib/database/execution-manager";

export async function POST(request: Request) {
  try {
    verifyCsrfOrigin(request);
    const { sessionId } = await getOrCreateSessionId();
    const raw = await parseJsonWithLimit(request);
    const body = transactionRequestSchema.parse(raw);

    if (body.action === "begin") {
      const config = getConnectionConfig(body.connectionId, sessionId);
      if (!config) {
        return NextResponse.json(
          { ok: false, error: "Connection is not active on backend." },
          { status: 404 },
        );
      }
      const res = await beginManagedTransaction({
        config,
        sessionId,
        database: body.database,
        schema: body.schema,
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (body.action === "commit") {
      await commitManagedTransaction(body.transactionId, sessionId);
      return NextResponse.json({ ok: true, status: "committed" });
    }

    await rollbackManagedTransaction(body.transactionId, sessionId);
    return NextResponse.json({ ok: true, status: "rolled_back" });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: sanitizeDbError(error) },
      { status: getApiErrorStatus(error) },
    );
  }
}
