import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type {
  DatabaseInfo,
  SchemaInfo,
  SchemaObjectsInfo,
} from "@/lib/database/adapters/database-adapter";
import { safeLocalStorage } from "@/lib/safe-storage";
import { useWorkspaceStore } from "@/stores/workspace-store";
import type {
  CellValue,
  ColumnMetadata,
  ConstraintMetadata,
  DatabaseConnection,
  DatabaseMetadata,
  IndexMetadata,
  IntrospectionLevel,
  RowRecord,
  SchemaMetadata,
} from "@/types/database";

export function redactConnectionUrlPassword(connectionUrl?: string): string | undefined {
  const trimmed = connectionUrl?.trim();
  if (!trimmed) return undefined;

  try {
    const parsed = new URL(trimmed);
    parsed.password = "";
    if (parsed.searchParams.has("password")) {
      parsed.searchParams.delete("password");
    }
    return parsed.toString();
  } catch {
    // Fallback for malformed URLs that still embed user:pass@host
    return trimmed
      .replace(/^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^:/@\s]+):[^@\s]*@/, "$1@")
      .replace(/([?&]password=)[^&\s]*/gi, "$1");
  }
}

interface ConnectionState {
  connections: DatabaseConnection[];
  activeConnectionId: string;
  activeDatabase: string;
  activeSchema: string;
  tableRows: Record<string, RowRecord[]>;

  setActiveConnection: (connectionId: string, database?: string, schema?: string) => void;
  setActiveSchema: (schema: string) => void;
  toggleConnectionStatus: (connectionId: string) => Promise<void>;
  deactivateConnection: (connectionId: string) => Promise<void>;

  // Live Backend Connection (Initial DB only) + On-demand Discovery
  connectLiveServer: (
    connInput: Omit<DatabaseConnection, "id" | "databases" | "status"> & { id?: string },
  ) => Promise<{ ok: boolean; error?: string; connection?: DatabaseConnection }>;
  fetchAvailableDatabases: (
    connectionId: string,
    includeTemplates?: boolean,
  ) => Promise<DatabaseInfo[]>;
  applySelectedDatabases: (
    connectionId: string,
    selectedNames: string[],
    availableList?: DatabaseInfo[],
  ) => void;
  refreshDatabases: (connectionId: string) => Promise<void>;
  loadSchemas: (connectionId: string, databaseName: string) => Promise<void>;
  loadSchemaObjects: (
    connectionId: string,
    databaseName: string,
    schemaName: string,
  ) => Promise<void>;
  loadTableColumns: (
    connectionId: string,
    databaseName: string,
    schemaName: string,
    tableName: string,
  ) => Promise<void>;
  toggleIncludeTemplates: (connectionId: string) => Promise<void>;
  toggleHideDatabase: (connectionId: string, databaseName: string) => void;

  // Connection CRUD & Metadata
  addConnection: (
    conn: Omit<DatabaseConnection, "id" | "databases" | "status">,
  ) => DatabaseConnection;
  updateConnection: (id: string, patch: Partial<DatabaseConnection>) => void;
  renameConnection: (id: string, newName: string) => void;
  setConnectionColor: (id: string, color: string) => void;
  setIntrospectionLevel: (id: string, level: IntrospectionLevel) => void;
  duplicateConnection: (id: string) => void;
  deleteConnection: (id: string) => Promise<void>;

  // Database, Schema, Table, Column DDL mutations
  createDatabase: (connectionId: string, dbName: string) => Promise<void>;
  renameDatabase: (
    connectionId: string,
    oldName: string,
    newName: string,
  ) => Promise<void>;
  dropDatabase: (connectionId: string, dbName: string) => Promise<void>;
  createSchema: (
    connectionId: string,
    databaseName: string,
    schemaName: string,
  ) => Promise<void>;
  renameSchema: (
    connectionId: string,
    databaseName: string,
    oldName: string,
    newName: string,
  ) => Promise<void>;
  dropSchema: (
    connectionId: string,
    databaseName: string,
    schemaName: string,
  ) => Promise<void>;
  createTable: (
    connectionId: string,
    databaseName: string,
    schemaName: string,
    tableName: string,
  ) => Promise<void>;
  renameTable: (
    connectionId: string,
    databaseName: string,
    schemaName: string,
    oldName: string,
    newName: string,
  ) => Promise<void>;
  truncateTable: (
    connectionId: string,
    databaseName: string,
    schemaName: string,
    tableName: string,
  ) => Promise<void>;
  dropTable: (
    connectionId: string,
    databaseName: string,
    schemaName: string,
    tableName: string,
  ) => Promise<void>;
  renameColumn: (
    connectionId: string,
    databaseName: string,
    schemaName: string,
    tableName: string,
    oldName: string,
    newName: string,
  ) => Promise<void>;
  dropColumn: (
    connectionId: string,
    databaseName: string,
    schemaName: string,
    tableName: string,
    columnName: string,
  ) => Promise<void>;

  // Live table row mutations
  updateTableCell: (
    tableKey: string,
    rowIndex: number,
    column: string,
    value: CellValue,
  ) => void;
  addTableRow: (tableKey: string, row: RowRecord) => void;
  deleteTableRows: (tableKey: string, rowIndices: number[]) => void;
}

function buildDatabaseNode(connId: string, db: DatabaseInfo): DatabaseMetadata {
  return {
    id: `${connId}:db:${db.name}`,
    name: db.name,
    owner: db.owner,
    encoding: db.encoding,
    allowConnect: db.allowConnect,
    isTemplate: db.isTemplate,
    sizeBytes: db.sizeBytes,
    isConnected: false,
    schemasLoaded: false,
    schemas: [],
  };
}

async function callObjectsApi(connectionId: string, payload: Record<string, unknown>) {
  const res = await fetch("/api/db/objects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ connectionId, ...payload }),
  });
  const data = (await res.json()) as { ok: boolean; error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "Database operation failed");
  }
}

export const useConnectionStore = create<ConnectionState>()(
  persist(
    (set, get) => ({
      connections: [],
      activeConnectionId: "",
      activeDatabase: "",
      activeSchema: "public",
      tableRows: {},

      setActiveConnection: (connectionId, database, schema) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) return;
        const firstDb = conn.databases[0];
        const nextDb = database ?? firstDb?.name ?? conn.database;
        const matchedDb = conn.databases.find((d) => d.name === nextDb) ?? firstDb;
        const nextSchema =
          schema ??
          matchedDb?.schemas[0]?.name ??
          (conn.engine === "postgresql" ? "public" : nextDb);
        set({
          activeConnectionId: connectionId,
          activeDatabase: nextDb,
          activeSchema: nextSchema,
        });
      },

      setActiveSchema: (schema) => set({ activeSchema: schema }),

      toggleConnectionStatus: async (connectionId) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) return;
        if (conn.status === "connected") {
          await get().deactivateConnection(connectionId);
          return;
        }
        if (conn.requiresPassword) {
          useWorkspaceStore.getState().openReconnectDialog(connectionId);
          return;
        }
        const res = await get().connectLiveServer(conn);
        if (!res.ok) {
          useWorkspaceStore.getState().openReconnectDialog(connectionId);
        }
      },

      deactivateConnection: async (connectionId) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (conn?.isLive) {
          await fetch("/api/db/connections", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "disconnect",
              config: {
                id: conn.id,
                name: conn.name,
                engine: conn.engine,
                host: conn.host,
                port: conn.port,
                database: conn.database,
                username: conn.username,
                sslMode: conn.sslMode,
              },
            }),
          }).catch(() => {});
        }
        set((state) => ({
          connections: state.connections.map((c) =>
            c.id === connectionId ? { ...c, status: "disconnected" } : c,
          ),
        }));
      },

      connectLiveServer: async (connInput) => {
        const id = connInput.id ?? `conn-${Date.now()}`;
        const existingConn = get().connections.find((c) => c.id === id);
        const configPayload = {
          id,
          name: connInput.name,
          engine: connInput.engine,
          host: connInput.host,
          port: connInput.port,
          database: connInput.database,
          username: connInput.username,
          password: connInput.password,
          sslMode: connInput.sslMode,
          connectionUrl: connInput.connectionUrl,
        };

        try {
          const res = await fetch("/api/db/connections", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "connect",
              config: configPayload,
            }),
          });
          const data = (await res.json()) as {
            ok: boolean;
            error?: string;
            version?: string;
            initialDatabase?: DatabaseInfo;
          };

          if (!res.ok || !data.ok) {
            return {
              ok: false,
              error: data.error || "Failed to connect to database server",
            };
          }

          const initialDbName = data.initialDatabase?.name ?? connInput.database;
          const persistedSelected = existingConn?.selectedDatabases;
          const selectedDatabases =
            persistedSelected && persistedSelected.length > 0
              ? persistedSelected
              : [initialDbName];

          const visibleDbNodes: DatabaseMetadata[] = selectedDatabases.map((dbName) => {
            const existingDbNode = existingConn?.databases.find((d) => d.name === dbName);
            if (existingDbNode) return existingDbNode;
            return buildDatabaseNode(id, {
              name: dbName,
              owner: connInput.username,
              encoding: connInput.engine === "postgresql" ? "UTF8" : "utf8mb4",
              allowConnect: true,
              isTemplate: false,
            });
          });

          const newOrUpdated: DatabaseConnection = {
            id,
            name: connInput.name,
            engine: connInput.engine,
            host: connInput.host,
            port: connInput.port,
            database: connInput.database,
            username: connInput.username,
            sslMode: connInput.sslMode,
            connectionUrl: redactConnectionUrlPassword(connInput.connectionUrl),
            color: connInput.color,
            status: "connected",
            requiresPassword: false,
            version: data.version,
            isLive: true,
            includeTemplates:
              existingConn?.includeTemplates ?? Boolean(connInput.includeTemplates),
            selectedDatabases,
            hiddenDatabases: existingConn?.hiddenDatabases ?? [],
            introspectionLevel: connInput.introspectionLevel ?? 2,
            databases: visibleDbNodes,
          };

          set((state) => ({
            connections: existingConn
              ? state.connections.map((c) => (c.id === id ? newOrUpdated : c))
              : [newOrUpdated, ...state.connections],
            activeConnectionId: id,
            activeDatabase: initialDbName,
            activeSchema: connInput.engine === "postgresql" ? "public" : initialDbName,
          }));

          return { ok: true, connection: newOrUpdated };
        } catch (err) {
          return {
            ok: false,
            error:
              err instanceof Error ? err.message : "Network error connecting to server",
          };
        }
      },

      fetchAvailableDatabases: async (connectionId, includeTemplates) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) throw new Error("Connection not found");
        if (!conn.isLive) return [];

        const res = await fetch("/api/db/discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            connectionId,
            action: "databases",
            includeTemplates: includeTemplates ?? Boolean(conn.includeTemplates),
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          databases?: DatabaseInfo[];
          error?: string;
        };
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "Failed to discover databases");
        }
        const list = data.databases ?? [];
        set((state) => ({
          connections: state.connections.map((c) =>
            c.id === connectionId ? { ...c, totalDatabasesCount: list.length } : c,
          ),
        }));
        return list;
      },

      applySelectedDatabases: (connectionId, selectedNames, availableList = []) => {
        set((state) => ({
          connections: state.connections.map((conn) => {
            if (conn.id !== connectionId) return conn;
            const nextSelected = Array.from(new Set(selectedNames));
            const nextDatabases: DatabaseMetadata[] = nextSelected.map((dbName) => {
              const existing = conn.databases.find((d) => d.name === dbName);
              if (existing) return existing;
              const info = availableList.find((a) => a.name === dbName);
              return buildDatabaseNode(
                connectionId,
                info ?? {
                  name: dbName,
                  owner: conn.username,
                  encoding: conn.engine === "postgresql" ? "UTF8" : "utf8mb4",
                  allowConnect: true,
                  isTemplate: false,
                },
              );
            });
            return {
              ...conn,
              selectedDatabases: nextSelected,
              hiddenDatabases: (conn.hiddenDatabases ?? []).filter(
                (h) => !nextSelected.includes(h),
              ),
              databases: nextDatabases,
            };
          }),
        }));
      },

      refreshDatabases: async (connectionId) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn?.isLive) return;
        // Refresh metadata for currently selected/visible databases without auto-adding new ones
        const available = await get().fetchAvailableDatabases(connectionId);
        const selected = conn.selectedDatabases ?? conn.databases.map((d) => d.name);
        set((state) => ({
          connections: state.connections.map((c) => {
            if (c.id !== connectionId) return c;
            return {
              ...c,
              databases: selected
                .filter((name) => available.some((a) => a.name === name))
                .map((name) => {
                  const existing = c.databases.find((d) => d.name === name);
                  const info = available.find((a) => a.name === name)!;
                  return existing
                    ? {
                        ...existing,
                        owner: info.owner,
                        encoding: info.encoding,
                        sizeBytes: info.sizeBytes,
                      }
                    : buildDatabaseNode(connectionId, info);
                }),
            };
          }),
        }));
      },

      loadSchemas: async (connectionId, databaseName) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn?.isLive) return;

        set((state) => ({
          connections: state.connections.map((c) =>
            c.id === connectionId
              ? {
                  ...c,
                  databases: c.databases.map((d) =>
                    d.name === databaseName ? { ...d, isLoading: true } : d,
                  ),
                }
              : c,
          ),
        }));

        try {
          const res = await fetch("/api/db/discover", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              connectionId,
              action: "schemas",
              database: databaseName,
            }),
          });
          const data = (await res.json()) as {
            ok: boolean;
            schemas?: SchemaInfo[];
            error?: string;
          };
          if (!res.ok || !data.ok)
            throw new Error(data.error || "Failed to load schemas");

          const schemas: SchemaMetadata[] = (data.schemas ?? []).map((s) => ({
            id: `${connectionId}:db:${databaseName}:sch:${s.name}`,
            name: s.name,
            owner: s.owner,
            isSystem: s.isSystem,
            objectsLoaded: false,
            tables: [],
            views: [],
            functions: [],
            procedures: [],
            sequences: [],
            types: [],
          }));

          set((state) => ({
            connections: state.connections.map((c) =>
              c.id === connectionId
                ? {
                    ...c,
                    databases: c.databases.map((d) =>
                      d.name === databaseName
                        ? {
                            ...d,
                            isLoading: false,
                            isConnected: true,
                            schemasLoaded: true,
                            schemas,
                          }
                        : d,
                    ),
                  }
                : c,
            ),
          }));
        } catch (err) {
          set((state) => ({
            connections: state.connections.map((c) =>
              c.id === connectionId
                ? {
                    ...c,
                    databases: c.databases.map((d) =>
                      d.name === databaseName ? { ...d, isLoading: false } : d,
                    ),
                  }
                : c,
            ),
          }));
          throw err;
        }
      },

      loadSchemaObjects: async (connectionId, databaseName, schemaName) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn?.isLive) return;

        set((state) => ({
          connections: state.connections.map((c) =>
            c.id === connectionId
              ? {
                  ...c,
                  databases: c.databases.map((d) =>
                    d.name === databaseName
                      ? {
                          ...d,
                          schemas: d.schemas.map((s) =>
                            s.name === schemaName ? { ...s, isLoading: true } : s,
                          ),
                        }
                      : d,
                  ),
                }
              : c,
          ),
        }));

        try {
          const res = await fetch("/api/db/discover", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              connectionId,
              action: "schemaObjects",
              database: databaseName,
              schema: schemaName,
            }),
          });
          const data = (await res.json()) as {
            ok: boolean;
            objects?: SchemaObjectsInfo;
            error?: string;
          };
          if (!res.ok || !data.ok || !data.objects) {
            throw new Error(data.error || "Failed to load schema objects");
          }

          const objs = data.objects;
          set((state) => ({
            connections: state.connections.map((c) =>
              c.id === connectionId
                ? {
                    ...c,
                    databases: c.databases.map((d) =>
                      d.name === databaseName
                        ? {
                            ...d,
                            schemas: d.schemas.map((s) =>
                              s.name === schemaName
                                ? {
                                    ...s,
                                    isLoading: false,
                                    objectsLoaded: true,
                                    tables: objs.tables.map((t) => ({
                                      id: `${connectionId}:db:${databaseName}:sch:${schemaName}:tbl:${t.name}`,
                                      name: t.name,
                                      rowCount: t.rowCount,
                                      sizeBytes: t.sizeBytes,
                                      columnsLoaded: false,
                                      columns: [],
                                      indexes: [],
                                      foreignKeys: [],
                                      constraints: [],
                                      ddl: `-- Lazy DDL for ${schemaName}.${t.name}`,
                                    })),
                                    views: objs.views,
                                    functions: objs.functions,
                                    procedures: objs.procedures,
                                    sequences: objs.sequences,
                                    types: objs.types,
                                  }
                                : s,
                            ),
                          }
                        : d,
                    ),
                  }
                : c,
            ),
          }));
        } catch (err) {
          set((state) => ({
            connections: state.connections.map((c) =>
              c.id === connectionId
                ? {
                    ...c,
                    databases: c.databases.map((d) =>
                      d.name === databaseName
                        ? {
                            ...d,
                            schemas: d.schemas.map((s) =>
                              s.name === schemaName ? { ...s, isLoading: false } : s,
                            ),
                          }
                        : d,
                    ),
                  }
                : c,
            ),
          }));
          throw err;
        }
      },

      loadTableColumns: async (connectionId, databaseName, schemaName, tableName) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn?.isLive) return;

        const res = await fetch("/api/db/discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            connectionId,
            action: "columns",
            database: databaseName,
            schema: schemaName,
            table: tableName,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          details?: {
            columns: ColumnMetadata[];
            indexes: IndexMetadata[];
            constraints: ConstraintMetadata[];
          };
          error?: string;
        };
        if (!res.ok || !data.ok || !data.details) {
          throw new Error(data.error || "Failed to load table columns");
        }

        const details = data.details;
        set((state) => ({
          connections: state.connections.map((c) =>
            c.id === connectionId
              ? {
                  ...c,
                  databases: c.databases.map((d) =>
                    d.name === databaseName
                      ? {
                          ...d,
                          schemas: d.schemas.map((s) =>
                            s.name === schemaName
                              ? {
                                  ...s,
                                  tables: s.tables.map((t) =>
                                    t.name === tableName
                                      ? {
                                          ...t,
                                          columnsLoaded: true,
                                          columns: details.columns,
                                          indexes: details.indexes,
                                          constraints: details.constraints,
                                        }
                                      : t,
                                  ),
                                }
                              : s,
                          ),
                        }
                      : d,
                  ),
                }
              : c,
          ),
        }));
      },

      toggleIncludeTemplates: async (connectionId) => {
        set((state) => ({
          connections: state.connections.map((c) =>
            c.id === connectionId ? { ...c, includeTemplates: !c.includeTemplates } : c,
          ),
        }));
      },

      toggleHideDatabase: (connectionId, databaseName) => {
        set((state) => ({
          connections: state.connections.map((c) => {
            if (c.id !== connectionId) return c;
            const nextSelected = (
              c.selectedDatabases ?? c.databases.map((d) => d.name)
            ).filter((name) => name !== databaseName);
            return {
              ...c,
              selectedDatabases: nextSelected,
              databases: c.databases.filter((d) => d.name !== databaseName),
            };
          }),
        }));
      },

      addConnection: (input) => {
        const id = `conn-${Date.now()}`;
        const newConn: DatabaseConnection = {
          ...input,
          id,
          status: "connected",
          selectedDatabases: [input.database],
          databases: [
            buildDatabaseNode(id, {
              name: input.database || "default",
              owner: input.username,
              encoding: "UTF8",
              allowConnect: true,
              isTemplate: false,
            }),
          ],
        };
        set((state) => ({
          connections: [...state.connections, newConn],
          activeConnectionId: newConn.id,
          activeDatabase: newConn.database,
          activeSchema: input.engine === "postgresql" ? "public" : input.database,
        }));
        return newConn;
      },

      updateConnection: (id, patch) => {
        set((state) => ({
          connections: state.connections.map((c) =>
            c.id === id ? { ...c, ...patch } : c,
          ),
        }));
      },

      renameConnection: (id, newName) => {
        const trimmed = newName.trim();
        if (!trimmed) return;
        set((state) => ({
          connections: state.connections.map((c) =>
            c.id === id ? { ...c, name: trimmed } : c,
          ),
        }));
      },

      setConnectionColor: (id, color) => {
        set((state) => ({
          connections: state.connections.map((c) => (c.id === id ? { ...c, color } : c)),
        }));
      },

      setIntrospectionLevel: (id, introspectionLevel) => {
        set((state) => ({
          connections: state.connections.map((c) =>
            c.id === id ? { ...c, introspectionLevel } : c,
          ),
        }));
      },

      duplicateConnection: (id) => {
        const source = get().connections.find((c) => c.id === id);
        if (!source) return;
        const copy: DatabaseConnection = {
          ...structuredClone(source),
          id: `conn-${Date.now()}`,
          name: `${source.name} (Copy)`,
          status: "disconnected",
        };
        set((state) => ({ connections: [...state.connections, copy] }));
      },

      deleteConnection: async (id) => {
        const conn = get().connections.find((c) => c.id === id);
        if (conn?.isLive) {
          await fetch(`/api/db/connections?id=${encodeURIComponent(id)}`, {
            method: "DELETE",
          }).catch(() => {});
        }
        set((state) => {
          const remaining = state.connections.filter((c) => c.id !== id);
          const nextActive =
            state.activeConnectionId === id
              ? (remaining[0]?.id ?? "")
              : state.activeConnectionId;
          return {
            connections: remaining,
            activeConnectionId: nextActive,
          };
        });
      },

      createDatabase: async (connectionId, dbName) => {
        const trimmed = dbName.trim();
        if (!trimmed) return;
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) return;
        if (conn.isLive) {
          await callObjectsApi(connectionId, {
            operation: "create",
            input: { kind: "database", name: trimmed },
          });
          // Add newly created database to visible selections
          set((state) => ({
            connections: state.connections.map((c) =>
              c.id === connectionId
                ? {
                    ...c,
                    selectedDatabases: Array.from(
                      new Set([...(c.selectedDatabases ?? []), trimmed]),
                    ),
                    databases: [
                      ...c.databases,
                      buildDatabaseNode(connectionId, {
                        name: trimmed,
                        owner: c.username,
                        encoding: "UTF8",
                        allowConnect: true,
                        isTemplate: false,
                      }),
                    ],
                  }
                : c,
            ),
          }));
        }
      },

      renameDatabase: async (connectionId, oldName, newName) => {
        const trimmed = newName.trim();
        if (!trimmed || trimmed === oldName) return;
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) return;
        if (conn.isLive) {
          await callObjectsApi(connectionId, {
            operation: "rename",
            input: { kind: "database", database: oldName, oldName, newName: trimmed },
          });
        }
        set((state) => ({
          connections: state.connections.map((c) =>
            c.id === connectionId
              ? {
                  ...c,
                  selectedDatabases: (c.selectedDatabases ?? []).map((n) =>
                    n === oldName ? trimmed : n,
                  ),
                  databases: c.databases.map((d) =>
                    d.name === oldName ? { ...d, name: trimmed } : d,
                  ),
                }
              : c,
          ),
        }));
      },

      dropDatabase: async (connectionId, dbName) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) return;
        if (conn.isLive) {
          await callObjectsApi(connectionId, {
            operation: "drop",
            input: { kind: "database", database: dbName, name: dbName },
          });
        }
        set((state) => ({
          connections: state.connections.map((c) =>
            c.id === connectionId
              ? {
                  ...c,
                  selectedDatabases: (c.selectedDatabases ?? []).filter(
                    (n) => n !== dbName,
                  ),
                  databases: c.databases.filter((d) => d.name !== dbName),
                }
              : c,
          ),
          activeDatabase:
            state.activeDatabase === dbName ? conn.database : state.activeDatabase,
        }));
      },

      createSchema: async (connectionId, databaseName, schemaName) => {
        const trimmed = schemaName.trim();
        if (!trimmed) return;
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) return;
        if (conn.isLive) {
          await callObjectsApi(connectionId, {
            operation: "create",
            input: { kind: "schema", database: databaseName, name: trimmed },
          });
          await get().loadSchemas(connectionId, databaseName);
        }
      },

      renameSchema: async (connectionId, databaseName, oldName, newName) => {
        const trimmed = newName.trim();
        if (!trimmed || trimmed === oldName) return;
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) return;
        if (conn.isLive) {
          await callObjectsApi(connectionId, {
            operation: "rename",
            input: { kind: "schema", database: databaseName, oldName, newName: trimmed },
          });
          await get().loadSchemas(connectionId, databaseName);
        }
      },

      dropSchema: async (connectionId, databaseName, schemaName) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) return;
        if (conn.isLive) {
          await callObjectsApi(connectionId, {
            operation: "drop",
            input: {
              kind: "schema",
              database: databaseName,
              name: schemaName,
              cascade: false,
            },
          });
          await get().loadSchemas(connectionId, databaseName);
        }
      },

      createTable: async (connectionId, databaseName, schemaName, tableName) => {
        const trimmed = tableName.trim();
        if (!trimmed) return;
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) return;
        if (conn.isLive) {
          await callObjectsApi(connectionId, {
            operation: "create",
            input: {
              kind: "table",
              database: databaseName,
              schema: schemaName,
              name: trimmed,
            },
          });
          await get().loadSchemaObjects(connectionId, databaseName, schemaName);
        }
      },

      renameTable: async (connectionId, databaseName, schemaName, oldName, newName) => {
        const trimmed = newName.trim();
        if (!trimmed || trimmed === oldName) return;
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) return;
        if (conn.isLive) {
          await callObjectsApi(connectionId, {
            operation: "rename",
            input: {
              kind: "table",
              database: databaseName,
              schema: schemaName,
              oldName,
              newName: trimmed,
            },
          });
          await get().loadSchemaObjects(connectionId, databaseName, schemaName);
        }
      },

      truncateTable: async (connectionId, databaseName, schemaName, tableName) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (conn?.isLive) {
          await callObjectsApi(connectionId, {
            operation: "truncate",
            database: databaseName,
            schema: schemaName,
            table: tableName,
          });
        }
      },

      dropTable: async (connectionId, databaseName, schemaName, tableName) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (conn?.isLive) {
          await callObjectsApi(connectionId, {
            operation: "drop",
            input: {
              kind: "table",
              database: databaseName,
              schema: schemaName,
              name: tableName,
            },
          });
          await get().loadSchemaObjects(connectionId, databaseName, schemaName);
        }
      },

      renameColumn: async (
        connectionId,
        databaseName,
        schemaName,
        tableName,
        oldName,
        newName,
      ) => {
        const trimmed = newName.trim();
        if (!trimmed || trimmed === oldName) return;
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) return;
        if (conn.isLive) {
          await callObjectsApi(connectionId, {
            operation: "rename",
            input: {
              kind: "column",
              database: databaseName,
              schema: schemaName,
              table: tableName,
              oldName,
              newName: trimmed,
            },
          });
          await get().loadTableColumns(connectionId, databaseName, schemaName, tableName);
        }
      },

      dropColumn: async (
        connectionId,
        databaseName,
        schemaName,
        tableName,
        columnName,
      ) => {
        const conn = get().connections.find((c) => c.id === connectionId);
        if (!conn) return;
        if (conn.isLive) {
          await callObjectsApi(connectionId, {
            operation: "drop",
            input: {
              kind: "column",
              database: databaseName,
              schema: schemaName,
              table: tableName,
              name: columnName,
            },
          });
          await get().loadTableColumns(connectionId, databaseName, schemaName, tableName);
        }
      },

      updateTableCell: (tableKey, rowIndex, column, value) => {
        set((state) => {
          const rows = state.tableRows[tableKey];
          if (!rows?.[rowIndex]) return state;
          const updated = rows.map((r, idx) =>
            idx === rowIndex ? { ...r, [column]: value } : r,
          );
          return {
            tableRows: {
              ...state.tableRows,
              [tableKey]: updated,
            },
          };
        });
      },

      addTableRow: (tableKey, row) => {
        set((state) => {
          const rows = state.tableRows[tableKey] ?? [];
          return {
            tableRows: {
              ...state.tableRows,
              [tableKey]: [row, ...rows],
            },
          };
        });
      },

      deleteTableRows: (tableKey, rowIndices) => {
        const indexSet = new Set(rowIndices);
        set((state) => {
          const rows = state.tableRows[tableKey] ?? [];
          return {
            tableRows: {
              ...state.tableRows,
              [tableKey]: rows.filter((_, idx) => !indexSet.has(idx)),
            },
          };
        });
      },
    }),
    {
      name: "datagrip-connections",
      version: 2,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        // Never store plaintext passwords in localStorage
        connections: state.connections.map((c) => {
          const { password: _pw, ...safeConn } = c;
          void _pw;
          return {
            ...safeConn,
            connectionUrl: redactConnectionUrlPassword(safeConn.connectionUrl),
            status: "disconnected" as const,
            requiresPassword: Boolean(c.isLive),
            databases: (c.selectedDatabases ?? c.databases.map((d) => d.name)).map(
              (name) => ({
                id: `${c.id}:db:${name}`,
                name,
                owner: c.username,
                encoding: c.engine === "postgresql" ? "UTF8" : "utf8mb4",
                allowConnect: true,
                isTemplate: false,
                isConnected: false,
                schemasLoaded: false,
                schemas: [],
              }),
            ),
          };
        }),
        activeConnectionId: state.activeConnectionId,
        activeDatabase: state.activeDatabase,
        activeSchema: state.activeSchema,
      }),
      migrate: (persisted) => {
        if (!persisted || typeof persisted !== "object") {
          return {
            connections: [],
            activeConnectionId: "",
            activeDatabase: "",
            activeSchema: "public",
          };
        }
        const state = persisted as Partial<ConnectionState>;
        if (!Array.isArray(state.connections)) {
          return state;
        }
        return {
          ...state,
          connections: state.connections.map((conn) => {
            if (!conn || typeof conn !== "object") return conn;
            const { password: _pw, ...safeConn } = conn as DatabaseConnection;
            void _pw;
            return {
              ...safeConn,
              connectionUrl: redactConnectionUrlPassword(safeConn.connectionUrl),
              status: "disconnected" as const,
              requiresPassword: Boolean(safeConn.isLive),
            };
          }),
        };
      },
    },
  ),
);
