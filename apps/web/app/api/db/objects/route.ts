import { objectsRequestSchema } from "@datagrip/contracts";
import { NextResponse } from "next/server";
import {
  getApiErrorStatus,
  getOrCreateSessionId,
  parseJsonWithLimit,
  sanitizeDbError,
  verifyCsrfOrigin,
} from "@/lib/database/api-security";
import {
  getAdapterForConfig,
  getConnectionConfig,
} from "@/lib/database/connection-manager";

export async function POST(request: Request) {
  try {
    verifyCsrfOrigin(request);
    const { sessionId } = await getOrCreateSessionId();
    const raw = await parseJsonWithLimit(request);
    const body = objectsRequestSchema.parse(raw);

    const config = getConnectionConfig(body.connectionId, sessionId);
    if (!config) {
      return NextResponse.json(
        { ok: false, error: "Connection is not active on server." },
        { status: 404 },
      );
    }

    const adapter = getAdapterForConfig(config);

    if (body.operation === "create") {
      await adapter.createObject(body.input);
    } else if (body.operation === "rename") {
      await adapter.renameObject(body.input);
    } else if (body.operation === "drop") {
      await adapter.dropObject(body.input);
    } else if (body.operation === "truncate") {
      await adapter.truncateTable(body.database, body.schema, body.table);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: sanitizeDbError(error) },
      { status: getApiErrorStatus(error) },
    );
  }
}
