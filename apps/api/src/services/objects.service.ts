import type { ObjectsRequest } from "@datagrip/contracts";
import { HTTPException } from "hono/http-exception";
import { getAdapterForConfig, getConnectionConfig } from "../database";

export async function handleDatabaseObjectOperation(
  body: ObjectsRequest,
  sessionId: string,
) {
  const config = getConnectionConfig(body.connectionId, sessionId);
  if (!config) {
    throw new HTTPException(404, {
      message: "Connection is not active on server.",
    });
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

  return { ok: true as const };
}
