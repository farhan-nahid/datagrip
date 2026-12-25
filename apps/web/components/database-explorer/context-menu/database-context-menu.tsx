"use client";

import type { DatabaseConnection, IntrospectionLevel } from "@datagrip/contracts";
import {
  Activity,
  ArrowRightLeft,
  BookOpen,
  Check,
  Clipboard,
  Code2,
  Columns3,
  Copy,
  Database,
  Download,
  Eye,
  FileCode2,
  FilePlus2,
  FolderPlus,
  FunctionSquare,
  GitCompare,
  Hash,
  Info,
  KeyRound,
  Layers,
  Navigation,
  Palette,
  Pencil,
  Play,
  PlayCircle,
  Plus,
  PowerOff,
  RefreshCw,
  Settings2,
  Share2,
  SlidersHorizontal,
  Table2,
  Trash2,
  Upload,
  UserPlus,
  Wrench,
} from "lucide-react";
import type * as React from "react";
import { toast } from "sonner";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useConnectionStore } from "@/stores/connection-store";
import { useEditorStore } from "@/stores/editor-store";
import { useExplorerStore } from "@/stores/explorer-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

export type ContextNodeType =
  "datasource" | "database" | "schema" | "table" | "view" | "function" | "column";

export interface ContextMenuTarget {
  nodeType: ContextNodeType;
  connection: DatabaseConnection;
  database?: string;
  schema?: string;
  table?: string;
  column?: string;
  objectName: string;
  ddl?: string;
}

const COLOR_OPTIONS = [
  { label: "Default", value: "#3574F0" },
  { label: "Red", value: "#E5534B" },
  { label: "Orange", value: "#E09B3D" },
  { label: "Yellow", value: "#E0A84C" },
  { label: "Green", value: "#57965C" },
  { label: "Blue", value: "#3574F0" },
  { label: "Purple", value: "#C792EA" },
];

export function DatabaseContextMenu({
  target,
  children,
}: {
  target: ContextMenuTarget;
  children: React.ReactNode;
}) {
  const {
    connections,
    deactivateConnection,
    toggleConnectionStatus,
    refreshDatabases,
    loadSchemas,
    loadSchemaObjects,
    loadTableColumns,
    setConnectionColor,
    setIntrospectionLevel,
    duplicateConnection,
    deleteConnection,
    toggleHideDatabase,
    toggleIncludeTemplates,
    dropSchema,
    dropTable,
    truncateTable,
    dropColumn,
  } = useConnectionStore();

  const { openNewConsole, openTableTab, runQuery } = useEditorStore();
  const { markSynced } = useExplorerStore();
  const {
    openConnectionDialog,
    openDdlDialog,
    openPropertiesDialog,
    openCreateObjectDialog,
    openRenameObjectDialog,
    openConfirmDialog,
    openManageDatabasesDialog,
    openDropDatabaseDialog,
    openTableDesigner,
    openImportDataDialog,
    openSchemaToolsDialog,
    setActiveBottomTab,
  } = useWorkspaceStore();

  const { nodeType, connection, database, schema, table, column, objectName } = target;
  const isPg = connection.engine === "postgresql";

  const qualifiedName =
    nodeType === "column" && schema && table && column
      ? `${schema}.${table}.${column}`
      : nodeType === "table" && schema
        ? `${schema}.${objectName}`
        : nodeType === "schema" && database
          ? `${database}.${objectName}`
          : objectName;

  const handleRefresh = async () => {
    try {
      if (nodeType === "datasource") {
        await refreshDatabases(connection.id);
      } else if (nodeType === "database" && database) {
        await loadSchemas(connection.id, database);
      } else if (nodeType === "schema" && database && schema) {
        await loadSchemaObjects(connection.id, database, schema);
      } else if (nodeType === "table" && database && schema && table) {
        await loadTableColumns(connection.id, database, schema, table);
      }
      markSynced();
      toast.success(`Refreshed ${objectName}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Refresh failed");
    }
  };

  const handleGenerateDdl = async (copyOnly = false) => {
    if (connection.isLive) {
      try {
        const res = await fetch("/api/db/discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            connectionId: connection.id,
            action: "ddl",
            object: {
              type: nodeType === "datasource" ? "datasource" : nodeType,
              database,
              schema,
              table,
              name: objectName,
            },
          }),
        });
        const data = (await res.json()) as { ok: boolean; ddl?: string; error?: string };
        if (res.ok && data.ok && data.ddl) {
          if (copyOnly) {
            await navigator.clipboard.writeText(data.ddl);
            toast.success("DDL copied to clipboard");
          } else {
            openDdlDialog(`${qualifiedName} — DDL`, data.ddl);
          }
          return;
        }
      } catch {
        // Fallback to local DDL
      }
    }
    const fallbackDdl = target.ddl ?? `-- DDL for ${nodeType} ${qualifiedName}`;
    if (copyOnly) {
      await navigator.clipboard.writeText(fallbackDdl);
      toast.success("DDL copied to clipboard");
    } else {
      openDdlDialog(`${qualifiedName} — DDL`, fallbackDdl);
    }
  };

  const handleCopyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`Copied ${label}`);
  };

  const handleProperties = () => {
    if (nodeType === "datasource") {
      openConnectionDialog(connection.id);
      return;
    }
    openPropertiesDialog(connection.id, {
      type: nodeType,
      database,
      schema,
      table,
      name: objectName,
    });
  };

  const handleRename = () => {
    openRenameObjectDialog({
      kind:
        nodeType === "datasource"
          ? "datasource"
          : (nodeType as "database" | "schema" | "table" | "column"),
      connectionId: connection.id,
      database,
      schema,
      table,
      oldName: objectName,
    });
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger>{children}</ContextMenuTrigger>
      <ContextMenuContent className="border-ide-border bg-ide-panel w-60 rounded-[3px] p-1 text-xs shadow-xl">
        {/* 1. Properties */}
        <ContextMenuItem onClick={handleProperties}>
          <Settings2 className="text-muted-foreground mr-2 size-3.5" />
          Properties
          <ContextMenuShortcut>Ctrl+Alt+Shift+S</ContextMenuShortcut>
        </ContextMenuItem>

        {(nodeType === "datasource" || nodeType === "database") && (
          <ContextMenuItem onClick={() => openManageDatabasesDialog(connection.id)}>
            <SlidersHorizontal className="text-ide-accent mr-2 size-3.5" />
            Manage Databases...
          </ContextMenuItem>
        )}

        {/* Table-specific quick jump */}
        {nodeType === "table" && database && schema && (
          <>
            <ContextMenuItem
              onClick={() => openTableTab(connection.id, database, schema, objectName)}
            >
              <Table2 className="mr-2 size-3.5 text-[#6897BB]" />
              Edit / Jump to Data
              <ContextMenuShortcut>F4</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem onClick={() => handleGenerateDdl(false)}>
              <Code2 className="text-muted-foreground mr-2 size-3.5" />
              Jump to DDL
              <ContextMenuShortcut>Ctrl+B</ContextMenuShortcut>
            </ContextMenuItem>
          </>
        )}

        <ContextMenuSeparator />

        {/* 2. New > */}
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <Plus className="text-ide-green mr-2 size-3.5" />
            New
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="border-ide-border bg-ide-panel w-52 rounded-[3px]">
            {(nodeType === "datasource" || nodeType === "database") && (
              <ContextMenuItem
                onClick={() => openCreateObjectDialog("database", connection.id)}
              >
                <Database className="mr-2 size-3.5 text-[#57965C]" />
                Database...
              </ContextMenuItem>
            )}
            {isPg &&
              (nodeType === "datasource" ||
                nodeType === "database" ||
                nodeType === "schema") && (
                <ContextMenuItem
                  onClick={() =>
                    openCreateObjectDialog(
                      "schema",
                      connection.id,
                      database ?? connection.database,
                    )
                  }
                >
                  <FolderPlus className="mr-2 size-3.5 text-[#C792EA]" />
                  Schema...
                </ContextMenuItem>
              )}
            {(nodeType === "schema" ||
              nodeType === "table" ||
              nodeType === "database") && (
              <ContextMenuItem
                onClick={() =>
                  openTableDesigner({
                    connectionId: connection.id,
                    database: database ?? connection.database,
                    schema: schema ?? "public",
                  })
                }
              >
                <Table2 className="mr-2 size-3.5 text-[#6897BB]" />
                Table (Designer)...
              </ContextMenuItem>
            )}
            {nodeType === "table" && schema && (
              <>
                <ContextMenuItem
                  onClick={() =>
                    openNewConsole(
                      connection.id,
                      database ?? connection.database,
                      schema,
                      `ALTER TABLE "${schema}"."${objectName}" ADD COLUMN new_column varchar(128);\n`,
                    )
                  }
                >
                  <Columns3 className="mr-2 size-3.5" />
                  Column (SQL)
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={() =>
                    openNewConsole(
                      connection.id,
                      database ?? connection.database,
                      schema,
                      `CREATE INDEX idx_${objectName}_col ON "${schema}"."${objectName}" (id);\n`,
                    )
                  }
                >
                  <KeyRound className="mr-2 size-3.5" />
                  Index (SQL)
                </ContextMenuItem>
              </>
            )}
            <ContextMenuItem
              onClick={() =>
                openNewConsole(
                  connection.id,
                  database ?? connection.database,
                  schema ?? "public",
                  `-- New View in ${schema ?? "public"}\nCREATE VIEW ${schema ?? "public"}.v_new_view AS\nSELECT 1 AS id;\n`,
                )
              }
            >
              <Eye className="mr-2 size-3.5 text-[#B3AE60]" />
              View
            </ContextMenuItem>
            {isPg && (
              <ContextMenuItem
                onClick={() =>
                  openNewConsole(
                    connection.id,
                    database ?? connection.database,
                    schema ?? "public",
                    `CREATE MATERIALIZED VIEW ${schema ?? "public"}.mv_summary AS\nSELECT 1 AS id;\n`,
                  )
                }
              >
                <Layers className="mr-2 size-3.5 text-[#B3AE60]" />
                Materialized View
              </ContextMenuItem>
            )}
            <ContextMenuItem
              onClick={() =>
                openNewConsole(
                  connection.id,
                  database ?? connection.database,
                  schema ?? "public",
                  `CREATE OR REPLACE FUNCTION ${schema ?? "public"}.fn_new() RETURNS void LANGUAGE plpgsql AS $$\nBEGIN\nEND;\n$$;\n`,
                )
              }
            >
              <FunctionSquare className="mr-2 size-3.5 text-[#CC7832]" />
              Function
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() =>
                openNewConsole(
                  connection.id,
                  database ?? connection.database,
                  schema ?? "public",
                  `CREATE OR REPLACE PROCEDURE ${schema ?? "public"}.sp_new() LANGUAGE plpgsql AS $$\nBEGIN\nEND;\n$$;\n`,
                )
              }
            >
              <PlayCircle className="mr-2 size-3.5 text-[#CC7832]" />
              Procedure
            </ContextMenuItem>
            {isPg && (
              <ContextMenuItem
                onClick={() =>
                  openNewConsole(
                    connection.id,
                    database ?? connection.database,
                    schema ?? "public",
                    `CREATE SEQUENCE ${schema ?? "public"}.seq_new START 1;\n`,
                  )
                }
              >
                <Hash className="mr-2 size-3.5 text-[#9876AA]" />
                Sequence
              </ContextMenuItem>
            )}
            {nodeType === "datasource" && (
              <ContextMenuItem
                onClick={() =>
                  openNewConsole(
                    connection.id,
                    connection.database,
                    "public",
                    `CREATE USER app_reader WITH PASSWORD 'change_me';\n`,
                  )
                }
              >
                <UserPlus className="mr-2 size-3.5" />
                User / Role
              </ContextMenuItem>
            )}
            <ContextMenuSeparator />
            <ContextMenuItem
              onClick={() =>
                openNewConsole(
                  connection.id,
                  database ?? connection.database,
                  schema ?? "public",
                )
              }
            >
              <FilePlus2 className="text-ide-green mr-2 size-3.5" />
              Query Console
            </ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>

        {/* 3. Copy/Paste > */}
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <Copy className="text-muted-foreground mr-2 size-3.5" />
            Copy/Paste
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="border-ide-border bg-ide-panel w-48 rounded-[3px]">
            <ContextMenuItem onClick={() => handleCopyText(objectName, "name")}>
              <Copy className="mr-2 size-3.5" />
              Copy Name
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() => handleCopyText(qualifiedName, "qualified name")}
            >
              <Clipboard className="mr-2 size-3.5" />
              Copy Qualified Name
            </ContextMenuItem>
            <ContextMenuItem onClick={() => handleGenerateDdl(true)}>
              <Code2 className="mr-2 size-3.5" />
              Copy DDL
            </ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>

        <ContextMenuSeparator />

        {/* 4. Refresh */}
        <ContextMenuItem onClick={handleRefresh}>
          <RefreshCw className="text-muted-foreground mr-2 size-3.5" />
          Refresh
          <ContextMenuShortcut>Ctrl+F5</ContextMenuShortcut>
        </ContextMenuItem>

        {/* 5. Deactivate / Connect */}
        {nodeType === "datasource" && (
          <ContextMenuItem
            onClick={() => {
              if (connection.status === "connected") {
                void deactivateConnection(connection.id);
                toast.info(`Deactivated "${connection.name}"`);
              } else {
                void toggleConnectionStatus(connection.id);
              }
            }}
          >
            <PowerOff className="text-muted-foreground mr-2 size-3.5" />
            {connection.status === "connected" ? "Deactivate" : "Connect"}
            <ContextMenuShortcut>Ctrl+F2</ContextMenuShortcut>
          </ContextMenuItem>
        )}

        {/* 6. Rename */}
        {(nodeType === "datasource" ||
          nodeType === "database" ||
          nodeType === "schema" ||
          nodeType === "table" ||
          nodeType === "column") && (
          <ContextMenuItem onClick={handleRename}>
            <Pencil className="text-muted-foreground mr-2 size-3.5" />
            Rename...
            <ContextMenuShortcut>Shift+F6</ContextMenuShortcut>
          </ContextMenuItem>
        )}

        {/* 7. Move > */}
        {nodeType === "datasource" && connections.length > 1 && (
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <ArrowRightLeft className="text-muted-foreground mr-2 size-3.5" />
              Move
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="border-ide-border bg-ide-panel w-44 rounded-[3px]">
              <ContextMenuItem onClick={() => toast.info("Moved to folder: Production")}>
                Folder: Production
              </ContextMenuItem>
              <ContextMenuItem onClick={() => toast.info("Moved to folder: Local")}>
                Folder: Local
              </ContextMenuItem>
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}

        {/* 8. Set Color > */}
        {(nodeType === "datasource" || nodeType === "database") && (
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <Palette className="text-muted-foreground mr-2 size-3.5" />
              Set Color
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="border-ide-border bg-ide-panel w-40 rounded-[3px]">
              {COLOR_OPTIONS.map((c) => (
                <ContextMenuItem
                  key={c.label}
                  onClick={() => {
                    setConnectionColor(connection.id, c.value);
                    toast.success(`Color set to ${c.label}`);
                  }}
                >
                  <span
                    className="mr-2 size-2.5 rounded-full"
                    style={{ backgroundColor: c.value }}
                  />
                  {c.label}
                  {connection.color === c.value && <Check className="ml-auto size-3" />}
                </ContextMenuItem>
              ))}
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}

        <ContextMenuSeparator />

        {/* 9 & 10. Quick Doc & Compare */}
        <ContextMenuItem onClick={handleProperties}>
          <BookOpen className="text-muted-foreground mr-2 size-3.5" />
          Quick Documentation
          <ContextMenuShortcut>Ctrl+Q</ContextMenuShortcut>
        </ContextMenuItem>

        {(nodeType === "database" || nodeType === "schema" || nodeType === "table") && (
          <ContextMenuItem
            onClick={() =>
              openSchemaToolsDialog({
                mode: "compare",
                connectionId: connection.id,
                database: database ?? connection.database,
                schema: schema ?? "public",
              })
            }
          >
            <GitCompare className="text-muted-foreground mr-2 size-3.5" />
            Compare Schema Structure
            <ContextMenuShortcut>Ctrl+D</ContextMenuShortcut>
          </ContextMenuItem>
        )}

        {/* 11. Navigation > */}
        {(nodeType === "database" || nodeType === "schema" || nodeType === "table") && (
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <Navigation className="text-muted-foreground mr-2 size-3.5" />
              Navigation
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="border-ide-border bg-ide-panel w-44 rounded-[3px]">
              <ContextMenuItem
                onClick={() => openNewConsole(connection.id, database, schema)}
              >
                Go to Database
              </ContextMenuItem>
              <ContextMenuItem
                onClick={() => openNewConsole(connection.id, database, schema)}
              >
                Go to Schema
              </ContextMenuItem>
              {table && (
                <ContextMenuItem
                  onClick={() =>
                    openTableTab(
                      connection.id,
                      database ?? connection.database,
                      schema ?? "public",
                      table,
                    )
                  }
                >
                  Go to Table Data
                </ContextMenuItem>
              )}
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}

        {/* 12. Introspection Level > */}
        {nodeType === "datasource" && (
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <Layers className="text-muted-foreground mr-2 size-3.5" />
              Introspection Level
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="border-ide-border bg-ide-panel w-44 rounded-[3px]">
              {([1, 2, 3, 4, "custom"] as IntrospectionLevel[]).map((lvl) => (
                <ContextMenuItem
                  key={String(lvl)}
                  onClick={() => {
                    setIntrospectionLevel(connection.id, lvl);
                    toast.success(`Introspection Level set to ${lvl}`);
                  }}
                >
                  {typeof lvl === "number" ? `Level ${lvl}` : "Custom..."}
                  {(connection.introspectionLevel ?? 2) === lvl && (
                    <Check className="ml-auto size-3" />
                  )}
                </ContextMenuItem>
              ))}
              {isPg && (
                <>
                  <ContextMenuSeparator />
                  <ContextMenuItem
                    onClick={() => void toggleIncludeTemplates(connection.id)}
                  >
                    <Check
                      className={`mr-2 size-3 ${
                        connection.includeTemplates ? "opacity-100" : "opacity-0"
                      }`}
                    />
                    Show Template Databases
                  </ContextMenuItem>
                </>
              )}
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}

        {/* 13. SQL Scripts > */}
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <FileCode2 className="text-muted-foreground mr-2 size-3.5" />
            SQL Scripts
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="border-ide-border bg-ide-panel w-48 rounded-[3px]">
            <ContextMenuItem
              onClick={() =>
                openNewConsole(
                  connection.id,
                  database ?? connection.database,
                  schema ?? "public",
                )
              }
            >
              Open SQL Console
            </ContextMenuItem>
            <ContextMenuItem onClick={() => handleGenerateDdl(false)}>
              Generate SQL (DDL)
            </ContextMenuItem>
            {nodeType === "table" && schema && (
              <ContextMenuItem
                onClick={() => {
                  const sql = `SELECT * FROM ${schema}.${objectName} LIMIT 50;`;
                  openNewConsole(
                    connection.id,
                    database ?? connection.database,
                    schema,
                    sql,
                  );
                  void runQuery(sql);
                }}
              >
                <Play className="text-ide-green mr-2 size-3.5" />
                Run SELECT *
              </ContextMenuItem>
            )}
          </ContextMenuSubContent>
        </ContextMenuSub>

        {/* 14. Object Actions > */}
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <Wrench className="text-muted-foreground mr-2 size-3.5" />
            Object Actions
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="border-ide-border bg-ide-panel w-48 rounded-[3px]">
            <ContextMenuItem onClick={() => handleGenerateDdl(false)}>
              Generate DDL
            </ContextMenuItem>
            <ContextMenuItem onClick={() => handleGenerateDdl(true)}>
              Copy DDL
            </ContextMenuItem>
            {nodeType === "datasource" && (
              <ContextMenuItem onClick={() => duplicateConnection(connection.id)}>
                Duplicate Data Source
              </ContextMenuItem>
            )}
            {nodeType === "database" && database && (
              <ContextMenuItem
                onClick={() => toggleHideDatabase(connection.id, database)}
              >
                Hide Database from Tree
              </ContextMenuItem>
            )}
            {nodeType === "table" && database && schema && (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem
                  onClick={() =>
                    openConfirmDialog({
                      title: `Truncate Table "${schema}.${objectName}"?`,
                      description:
                        "This will permanently delete all rows in this table. This action cannot be undone.",
                      confirmLabel: "Truncate",
                      destructive: true,
                      onConfirm: async () => {
                        await truncateTable(connection.id, database, schema, objectName);
                        toast.success(`Truncated ${schema}.${objectName}`);
                      },
                    })
                  }
                >
                  Truncate Table...
                </ContextMenuItem>
              </>
            )}
            {(nodeType === "schema" || nodeType === "table" || nodeType === "column") && (
              <ContextMenuItem
                onClick={() =>
                  openConfirmDialog({
                    title: `Drop ${nodeType} "${qualifiedName}"?`,
                    description: `This will execute DROP ${nodeType.toUpperCase()} on the server. This action is destructive.`,
                    confirmLabel: `Drop ${nodeType}`,
                    destructive: true,
                    onConfirm: async () => {
                      if (nodeType === "schema" && database && schema) {
                        await dropSchema(connection.id, database, schema);
                      } else if (nodeType === "table" && database && schema) {
                        await dropTable(connection.id, database, schema, objectName);
                      } else if (
                        nodeType === "column" &&
                        database &&
                        schema &&
                        table &&
                        column
                      ) {
                        await dropColumn(connection.id, database, schema, table, column);
                      }
                      toast.info(`Dropped ${qualifiedName}`);
                    },
                  })
                }
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="mr-2 size-3.5" />
                Drop {nodeType}...
              </ContextMenuItem>
            )}
          </ContextMenuSubContent>
        </ContextMenuSub>

        {/* 15. Tools > */}
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <Wrench className="text-muted-foreground mr-2 size-3.5" />
            Tools
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="border-ide-border bg-ide-panel w-48 rounded-[3px]">
            <ContextMenuItem
              onClick={() => openNewConsole(connection.id, database, schema)}
            >
              Open Query Console
            </ContextMenuItem>
            <ContextMenuItem onClick={() => openConnectionDialog(connection.id)}>
              Manage Data Sources
            </ContextMenuItem>
            <ContextMenuItem onClick={handleRefresh}>Synchronize</ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>

        {/* 16. Import/Export > */}
        {nodeType === "table" && database && schema && (
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <Download className="text-muted-foreground mr-2 size-3.5" />
              Import/Export
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="border-ide-border bg-ide-panel w-48 rounded-[3px]">
              <ContextMenuItem
                onClick={() =>
                  openImportDataDialog({
                    connectionId: connection.id,
                    database,
                    schema,
                    tableName: objectName,
                    format: "csv",
                  })
                }
              >
                <Upload className="mr-2 size-3.5" />
                Import from CSV...
              </ContextMenuItem>
              <ContextMenuItem
                onClick={() =>
                  openImportDataDialog({
                    connectionId: connection.id,
                    database,
                    schema,
                    tableName: objectName,
                    format: "json",
                  })
                }
              >
                <Upload className="mr-2 size-3.5" />
                Import from JSON...
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                onClick={() => openTableTab(connection.id, database, schema, objectName)}
              >
                <Download className="mr-2 size-3.5" />
                Open Grid to Export CSV/JSON/XLS
              </ContextMenuItem>
              <ContextMenuItem onClick={() => handleGenerateDdl(false)}>
                Export DDL
              </ContextMenuItem>
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}

        {/* 17. Diagrams > */}
        {(nodeType === "database" || nodeType === "schema" || nodeType === "table") && (
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <Share2 className="text-muted-foreground mr-2 size-3.5" />
              Diagrams
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="border-ide-border bg-ide-panel w-44 rounded-[3px]">
              <ContextMenuItem
                onClick={() =>
                  openSchemaToolsDialog({
                    mode: "diagram",
                    connectionId: connection.id,
                    database: database ?? connection.database,
                    schema: schema ?? "public",
                  })
                }
              >
                Show ER Diagram
              </ContextMenuItem>
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}

        {/* 18. DDL Mapping > */}
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <Code2 className="text-muted-foreground mr-2 size-3.5" />
            DDL Mapping
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="border-ide-border bg-ide-panel w-44 rounded-[3px]">
            <ContextMenuItem onClick={() => handleGenerateDdl(false)}>
              Generate DDL
            </ContextMenuItem>
            <ContextMenuItem onClick={() => toast.info("Configure DDL Mapping")}>
              Configure DDL Mapping...
            </ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>

        {/* 19. Diagnostics > */}
        {(nodeType === "datasource" || nodeType === "database") && (
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <Activity className="text-muted-foreground mr-2 size-3.5" />
              Diagnostics
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="border-ide-border bg-ide-panel w-48 rounded-[3px]">
              <ContextMenuItem
                onClick={async () => {
                  try {
                    await refreshDatabases(connection.id);
                    toast.success(`Connection "${connection.name}" healthy`);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Test failed");
                  }
                }}
              >
                Test Connection
              </ContextMenuItem>
              <ContextMenuItem onClick={handleProperties}>
                <Info className="mr-2 size-3.5" />
                Inspect Database
              </ContextMenuItem>
              <ContextMenuItem onClick={() => setActiveBottomTab("messages")}>
                View Connection Logs
              </ContextMenuItem>
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}

        {/* 20. Drop Database / Remove Data Source */}
        {nodeType === "database" && database && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              onClick={() => openDropDatabaseDialog(connection.id, database)}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="mr-2 size-3.5" />
              Drop Database...
            </ContextMenuItem>
          </>
        )}

        {nodeType === "datasource" && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              onClick={() =>
                openConfirmDialog({
                  title: `Remove Data Source "${connection.name}"?`,
                  description:
                    "This removes the saved connection from Database Explorer. Your actual server databases and data will NOT be deleted.",
                  confirmLabel: "Remove Data Source",
                  destructive: true,
                  onConfirm: async () => {
                    await deleteConnection(connection.id);
                    toast.info(`Removed data source "${connection.name}"`);
                  },
                })
              }
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="mr-2 size-3.5" />
              Remove Data Source
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
