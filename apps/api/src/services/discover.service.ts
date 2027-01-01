import type { DiscoverRequest } from "@datagrip/contracts";
import { HTTPException } from "hono/http-exception";
import { getAdapterForConfig, getConnectionConfig } from "../database";

export async function executeDiscovery(body: DiscoverRequest, sessionId: string) {
  const config = getConnectionConfig(body.connectionId, sessionId);
  if (!config) {
    throw new HTTPException(404, {
      message: "Connection is not active on server. Please reconnect.",
    });
  }

  const adapter = getAdapterForConfig(config);

  switch (body.action) {
    case "databases": {
      const databases = await adapter.discoverDatabases(Boolean(body.includeTemplates));
      return { ok: true as const, databases };
    }
    case "schemas": {
      if (!body.database) {
        throw new HTTPException(400, { message: "Database name is required" });
      }
      const schemas = await adapter.getSchemas(body.database);
      return { ok: true as const, schemas };
    }
    case "schemaObjects": {
      if (!body.database || !body.schema) {
        throw new HTTPException(400, {
          message: "Database and schema are required",
        });
      }
      const objects = await adapter.getSchemaObjects(body.database, body.schema);
      return { ok: true as const, objects };
    }
    case "columns": {
      if (!body.database || !body.schema || !body.table) {
        throw new HTTPException(400, {
          message: "Database, schema, and table are required",
        });
      }
      const details = await adapter.getTableDetails(
        body.database,
        body.schema,
        body.table,
      );
      return { ok: true as const, details };
    }
    case "properties": {
      if (!body.object) {
        throw new HTTPException(400, { message: "Object reference is required" });
      }
      const properties = await adapter.getObjectProperties(body.object);
      return { ok: true as const, properties };
    }
    case "ddl": {
      if (!body.object) {
        throw new HTTPException(400, { message: "Object reference is required" });
      }
      const ddl = await adapter.generateDDL(body.object);
      return { ok: true as const, ddl };
    }
  }
}
