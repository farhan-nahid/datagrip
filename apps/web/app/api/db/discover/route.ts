import { discoverRequestSchema } from "@datagrip/contracts";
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
    const body = discoverRequestSchema.parse(raw);

    const config = getConnectionConfig(body.connectionId, sessionId);
    if (!config) {
      return NextResponse.json(
        { ok: false, error: "Connection is not active on server. Please reconnect." },
        { status: 404 },
      );
    }

    const adapter = getAdapterForConfig(config);

    switch (body.action) {
      case "databases": {
        const databases = await adapter.discoverDatabases(Boolean(body.includeTemplates));
        return NextResponse.json({ ok: true, databases });
      }
      case "schemas": {
        if (!body.database) throw new Error("Database name is required");
        const schemas = await adapter.getSchemas(body.database);
        return NextResponse.json({ ok: true, schemas });
      }
      case "schemaObjects": {
        if (!body.database || !body.schema)
          throw new Error("Database and schema are required");
        const objects = await adapter.getSchemaObjects(body.database, body.schema);
        return NextResponse.json({ ok: true, objects });
      }
      case "columns": {
        if (!body.database || !body.schema || !body.table) {
          throw new Error("Database, schema, and table are required");
        }
        const details = await adapter.getTableDetails(
          body.database,
          body.schema,
          body.table,
        );
        return NextResponse.json({ ok: true, details });
      }
      case "properties": {
        if (!body.object) throw new Error("Object reference is required");
        const properties = await adapter.getObjectProperties(body.object);
        return NextResponse.json({ ok: true, properties });
      }
      case "ddl": {
        if (!body.object) throw new Error("Object reference is required");
        const ddl = await adapter.generateDDL(body.object);
        return NextResponse.json({ ok: true, ddl });
      }
    }
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: sanitizeDbError(error) },
      { status: getApiErrorStatus(error) },
    );
  }
}
