import { NextResponse } from "next/server";
import { z } from "zod";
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

const txSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("begin"),
    connectionId: z.string().min(1).max(128),
    database: z.string().min(1).max(128),
    schema: z.string().max(128).optional(),
  }),
  z.object({
    action: z.literal("commit"),
    transactionId: z.string().min(1).max(128),
  }),
  z.object({
    action: z.literal("rollback"),
    transactionId: z.string().min(1).max(128),
  }),
]);

export async function POST(request: Request) {
  try {
    verifyCsrfOrigin(request);
    const { sessionId } = await getOrCreateSessionId();
    const raw = await parseJsonWithLimit(request);
    const body = txSchema.parse(raw);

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
