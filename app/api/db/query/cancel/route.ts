import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getApiErrorStatus,
  getOrCreateSessionId,
  parseJsonWithLimit,
  sanitizeDbError,
  verifyCsrfOrigin,
} from "@/lib/database/api-security";
import { cancelActiveQuery } from "@/lib/database/execution-manager";

const cancelSchema = z.object({
  executionId: z.string().min(1).max(128),
});

export async function POST(request: Request) {
  try {
    verifyCsrfOrigin(request);
    const { sessionId } = await getOrCreateSessionId();
    const raw = await parseJsonWithLimit(request);
    const parsed = cancelSchema.parse(raw);
    const res = await cancelActiveQuery(parsed.executionId, sessionId);
    return NextResponse.json({
      ...res,
      message: res.ok ? res.message : sanitizeDbError(res.message),
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: sanitizeDbError(error) },
      { status: getApiErrorStatus(error) },
    );
  }
}
