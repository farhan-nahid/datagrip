"use client";

import type {
  DatabaseConnection,
  DatabaseMetadata,
  SchemaMetadata,
  TableMetadata,
} from "@datagrip/contracts";
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  Database,
  FilePlus2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Server,
  SlidersHorizontal,
  X,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { DatabaseContextMenu } from "@/components/database-explorer/context-menu/database-context-menu";
import { DatabaseSelectorPopover } from "@/components/database-explorer/database-selector-popover";
import { DbObjectIcon, EngineIcon } from "@/components/shared/db-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useConnectionStore } from "@/stores/connection-store";
import { useEditorStore } from "@/stores/editor-store";
import { useExplorerStore } from "@/stores/explorer-store";
import { usePreferencesStore } from "@/stores/preferences-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

export function DatabaseExplorer() {
  const [showSearch, setShowSearch] = React.useState(false);

  const {
    connections,
    activeConnectionId,
    tableRows,
    setActiveConnection,
    refreshDatabases,
    loadSchemas,
    loadSchemaObjects,
    loadTableColumns,
  } = useConnectionStore();

  const {
    expandedIds,
    selectedNode,
    searchQuery,
    toggleNode,
    setExpanded,
    collapseAll,
    setSelectedNode,
    setSearchQuery,
    markSynced,
  } = useExplorerStore();

  const { explorerFontSize } = usePreferencesStore();
  const { openNewConsole, openTableTab } = useEditorStore();
  const { openConnectionDialog, openDdlDialog, openManageDatabasesDialog } =
    useWorkspaceStore();

  const query = searchQuery.trim().toLowerCase();

  const isSelected = (
    type: string,
    connectionId: string,
    database?: string,
    schema?: string,
    objectName?: string,
  ) =>
    selectedNode?.type === type &&
    selectedNode?.connectionId === connectionId &&
    (database === undefined || selectedNode?.database === database) &&
    (schema === undefined || selectedNode?.schema === schema) &&
    (objectName === undefined || selectedNode?.objectName === objectName);

  const handleToggleDatabase = async (conn: DatabaseConnection, db: DatabaseMetadata) => {
    const nextExpanded = !expandedIds[db.id];
    toggleNode(db.id);
    if (nextExpanded && conn.isLive && !db.schemasLoaded) {
      try {
        await loadSchemas(conn.id, db.name);
        setExpanded(`${db.id}:schemas`, true);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : `Failed to load schemas for ${db.name}`,
        );
      }
    }
  };

  const handleToggleSchema = async (
    conn: DatabaseConnection,
    db: DatabaseMetadata,
    sch: SchemaMetadata,
  ) => {
    const nextExpanded = !expandedIds[sch.id];
    toggleNode(sch.id);
    if (nextExpanded && conn.isLive && !sch.objectsLoaded) {
      try {
        await loadSchemaObjects(conn.id, db.name, sch.name);
        setExpanded(`${sch.id}:tables`, true);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : `Failed to load objects for ${sch.name}`,
        );
      }
    }
  };

  const handleToggleTable = async (
    conn: DatabaseConnection,
    db: DatabaseMetadata,
    sch: SchemaMetadata,
    tbl: TableMetadata,
  ) => {
    const nextExpanded = !expandedIds[tbl.id];
    toggleNode(tbl.id);
    if (nextExpanded && conn.isLive && !tbl.columnsLoaded) {
      try {
        await loadTableColumns(conn.id, db.name, sch.name, tbl.name);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : `Failed to load columns for ${tbl.name}`,
        );
      }
    }
  };

  const handleRefreshAll = async () => {
    for (const conn of connections) {
      if (conn.isLive && conn.status === "connected") {
        await refreshDatabases(conn.id).catch(() => {});
      }
    }
    markSynced();
    toast.success("Database explorer synchronized");
  };

  return (
    <div className="bg-ide-panel flex h-full flex-col text-xs">
      {/* Header */}
      <div className="border-ide-border flex h-8 shrink-0 items-center justify-between border-b px-2">
        <span className="text-foreground font-medium">Database Explorer</span>
        <div className="flex items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="New Data Source"
                  onClick={() => openConnectionDialog(null)}
                  className="text-muted-foreground hover:text-foreground size-5 rounded-[3px]"
                />
              }
            >
              <Plus className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent>New Data Source</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="New Query Console"
                  onClick={() => openNewConsole()}
                  className="text-muted-foreground hover:text-foreground size-5 rounded-[3px]"
                />
              }
            >
              <FilePlus2 className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent>New Query Console</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Manage Databases"
                  disabled={!activeConnectionId}
                  onClick={() => openManageDatabasesDialog(activeConnectionId)}
                  className="text-muted-foreground hover:text-foreground size-5 rounded-[3px] disabled:opacity-35"
                />
              }
            >
              <SlidersHorizontal className="size-3" />
            </TooltipTrigger>
            <TooltipContent>Manage Databases</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Refresh & Synchronize"
                  onClick={() => void handleRefreshAll()}
                  className="text-muted-foreground hover:text-foreground size-5 rounded-[3px]"
                />
              }
            >
              <RefreshCw className="size-3" />
            </TooltipTrigger>
            <TooltipContent>Refresh & Synchronize (Ctrl+F5)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Filter Databases & Objects"
                  onClick={() => setShowSearch((v) => !v)}
                  className={cn(
                    "text-muted-foreground hover:text-foreground size-5 rounded-[3px]",
                    showSearch && "bg-ide-selection text-foreground",
                  )}
                />
              }
            >
              <Search className="size-3" />
            </TooltipTrigger>
            <TooltipContent>Filter Databases & Objects</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Collapse All"
                  onClick={collapseAll}
                  className="text-muted-foreground hover:text-foreground size-5 rounded-[3px]"
                />
              }
            >
              <ChevronsDownUp className="size-3" />
            </TooltipTrigger>
            <TooltipContent>Collapse All</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Optional Search Filter */}
      {showSearch && (
        <div className="border-ide-border bg-ide-surface flex items-center gap-1 border-b px-2 py-1">
          <Search className="text-muted-foreground size-3 shrink-0" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter databases, tables, columns..."
            className="h-5 border-0 bg-transparent px-1 text-xs shadow-none focus-visible:ring-0"
            autoFocus
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      )}

      {/* Tree Content */}
      <ScrollArea className="flex-1">
        <div className="py-1" style={{ fontSize: `${explorerFontSize}px` }}>
          {connections.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2.5 px-4 py-12 text-center">
              <Database className="text-muted-foreground/60 size-7" />
              <div>
                <div className="text-foreground text-xs font-medium">
                  No database connections
                </div>
                <div className="text-muted-foreground mt-0.5 text-[11px]">
                  Add your first database connection to get started.
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => openConnectionDialog(null)}
                className="h-7 gap-1 rounded-[3px] text-xs"
              >
                <Plus className="size-3.5" />
                Add Data Source
              </Button>
            </div>
          ) : (
            <div role="tree" aria-label="Database Objects">
              {connections.map((conn) => {
                const connExpanded = Boolean(expandedIds[conn.id]);
                const hiddenSet = new Set(conn.hiddenDatabases ?? []);
                const visibleDbs = conn.databases.filter((db) => {
                  if (hiddenSet.has(db.name)) return false;
                  if (!query) return true;
                  return (
                    db.name.toLowerCase().includes(query) ||
                    db.schemas.some(
                      (s) =>
                        s.name.toLowerCase().includes(query) ||
                        s.tables.some((t) => t.name.toLowerCase().includes(query)),
                    )
                  );
                });

                return (
                  <div key={conn.id}>
                    <DatabaseContextMenu
                      target={{
                        nodeType: "datasource",
                        connection: conn,
                        objectName: conn.name,
                      }}
                    >
                      <TreeRow
                        depth={0}
                        expanded={connExpanded}
                        hasChildren
                        selected={isSelected("connection", conn.id)}
                        onToggle={() => toggleNode(conn.id)}
                        onClick={() => {
                          setSelectedNode({ type: "connection", connectionId: conn.id });
                          setActiveConnection(conn.id);
                        }}
                        icon={
                          <div className="relative flex items-center">
                            <EngineIcon engine={conn.engine} />
                            <span
                              className={cn(
                                "ring-ide-panel absolute -right-0.5 -bottom-0.5 size-1.5 rounded-full ring-1",
                                conn.status === "connected"
                                  ? "bg-ide-green"
                                  : "bg-muted-foreground",
                              )}
                            />
                          </div>
                        }
                        label={conn.name}
                        badgeSlot={
                          <DatabaseSelectorPopover
                            connection={conn}
                            visibleCount={visibleDbs.length}
                            totalCount={conn.totalDatabasesCount ?? conn.databases.length}
                          />
                        }
                      />
                    </DatabaseContextMenu>

                    {connExpanded && (
                      <div>
                        {visibleDbs.length === 0 && (
                          <div className="text-muted-foreground flex flex-col items-start gap-1.5 py-2 pr-3 pl-8 text-[11px]">
                            <span>No databases selected.</span>
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => openManageDatabasesDialog(conn.id)}
                              className="h-5.5 gap-1 rounded-[3px] px-2 text-[11px]"
                            >
                              <SlidersHorizontal className="size-3" />
                              Manage Databases
                            </Button>
                          </div>
                        )}

                        {visibleDbs.map((db) => {
                          const dbExpanded = Boolean(expandedIds[db.id]);
                          const schemasExpanded = Boolean(
                            expandedIds[`${db.id}:schemas`],
                          );

                          return (
                            <div key={db.id}>
                              <DatabaseContextMenu
                                target={{
                                  nodeType: "database",
                                  connection: conn,
                                  database: db.name,
                                  objectName: db.name,
                                }}
                              >
                                <TreeRow
                                  depth={1}
                                  expanded={dbExpanded}
                                  hasChildren
                                  loading={db.isLoading}
                                  selected={isSelected(
                                    "database",
                                    conn.id,
                                    db.name,
                                    undefined,
                                    db.name,
                                  )}
                                  onToggle={() => void handleToggleDatabase(conn, db)}
                                  onClick={() => {
                                    setSelectedNode({
                                      type: "database",
                                      connectionId: conn.id,
                                      database: db.name,
                                      objectName: db.name,
                                    });
                                    setActiveConnection(conn.id, db.name);
                                  }}
                                  icon={<DbObjectIcon kind="database" />}
                                  label={db.name}
                                  badge={
                                    db.schemas.length > 0
                                      ? `${db.schemas.length}`
                                      : db.isTemplate
                                        ? "template"
                                        : undefined
                                  }
                                />
                              </DatabaseContextMenu>

                              {dbExpanded && (
                                <div>
                                  {/* Schemas (or direct tables if schemas loaded) */}
                                  {db.schemas.map((sch) => (
                                    <SchemaBranch
                                      key={sch.id}
                                      conn={conn}
                                      db={db}
                                      schema={sch}
                                      query={query}
                                      tableRows={tableRows}
                                      expandedIds={expandedIds}
                                      isSelected={isSelected}
                                      onToggleSchema={() =>
                                        void handleToggleSchema(conn, db, sch)
                                      }
                                      onToggleFolder={(id) => toggleNode(id)}
                                      onToggleTable={(tbl) =>
                                        void handleToggleTable(conn, db, sch, tbl)
                                      }
                                      onSelect={setSelectedNode}
                                      onOpenTable={(tbl) =>
                                        openTableTab(conn.id, db.name, sch.name, tbl.name)
                                      }
                                      onViewDdl={(title, ddl) =>
                                        openDdlDialog(title, ddl)
                                      }
                                    />
                                  ))}

                                  {!db.isLoading &&
                                    db.schemasLoaded &&
                                    db.schemas.length === 0 && (
                                      <div className="text-muted-foreground py-1 pl-10 text-[11px] italic">
                                        No schemas found
                                      </div>
                                    )}

                                  {/* Extensions folder */}
                                  {db.extensions && db.extensions.length > 0 && (
                                    <>
                                      <TreeRow
                                        depth={2}
                                        expanded={schemasExpanded}
                                        hasChildren
                                        onToggle={() => toggleNode(`${db.id}:extensions`)}
                                        onClick={() => toggleNode(`${db.id}:extensions`)}
                                        icon={
                                          <DbObjectIcon
                                            kind="folder"
                                            open={Boolean(
                                              expandedIds[`${db.id}:extensions`],
                                            )}
                                          />
                                        }
                                        label="Extensions"
                                        badge={String(db.extensions.length)}
                                      />
                                      {expandedIds[`${db.id}:extensions`] &&
                                        db.extensions.map((ext) => (
                                          <TreeRow
                                            key={ext.name}
                                            depth={3}
                                            hasChildren={false}
                                            icon={<DbObjectIcon kind="extension" />}
                                            label={ext.name}
                                            badge={ext.version}
                                          />
                                        ))}
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {/* Server Objects */}
                        <TreeRow
                          depth={1}
                          hasChildren={false}
                          icon={
                            <Server className="text-muted-foreground size-3.5 shrink-0" />
                          }
                          label="Server Objects"
                          badge={conn.version?.split(" ")[0]}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

interface SchemaBranchProps {
  conn: DatabaseConnection;
  db: DatabaseMetadata;
  schema: SchemaMetadata;
  query: string;
  tableRows: Record<string, unknown[]>;
  expandedIds: Record<string, boolean>;
  isSelected: (
    type: string,
    cid: string,
    database?: string,
    schema?: string,
    obj?: string,
  ) => boolean;
  onToggleSchema: () => void;
  onToggleFolder: (id: string) => void;
  onToggleTable: (table: TableMetadata) => void;
  onSelect: (node: {
    type:
      | "schema"
      | "table"
      | "view"
      | "function"
      | "procedure"
      | "sequence"
      | "type"
      | "column";
    connectionId: string;
    database?: string;
    schema?: string;
    objectName?: string;
    tableName?: string;
    columnName?: string;
  }) => void;
  onOpenTable: (table: TableMetadata) => void;
  onViewDdl: (title: string, ddl: string) => void;
}

function SchemaBranch({
  conn,
  db,
  schema,
  query,
  tableRows,
  expandedIds,
  isSelected,
  onToggleSchema,
  onToggleFolder,
  onToggleTable,
  onSelect,
  onOpenTable,
  onViewDdl,
}: SchemaBranchProps) {
  const schemaExpanded = Boolean(expandedIds[schema.id]);
  const tablesFolderId = `${schema.id}:tables`;
  const viewsFolderId = `${schema.id}:views`;
  const functionsFolderId = `${schema.id}:functions`;
  const proceduresFolderId = `${schema.id}:procedures`;
  const sequencesFolderId = `${schema.id}:sequences`;
  const typesFolderId = `${schema.id}:types`;

  const filteredTables = query
    ? schema.tables.filter(
        (t) =>
          t.name.toLowerCase().includes(query) ||
          t.columns.some((c) => c.name.toLowerCase().includes(query)),
      )
    : schema.tables;

  const filteredViews = query
    ? schema.views.filter((v) => v.name.toLowerCase().includes(query))
    : schema.views;

  return (
    <div>
      <DatabaseContextMenu
        target={{
          nodeType: "schema",
          connection: conn,
          database: db.name,
          schema: schema.name,
          objectName: schema.name,
        }}
      >
        <TreeRow
          depth={2}
          expanded={schemaExpanded}
          hasChildren
          loading={schema.isLoading}
          selected={isSelected("schema", conn.id, db.name, schema.name, schema.name)}
          onToggle={onToggleSchema}
          onClick={() =>
            onSelect({
              type: "schema",
              connectionId: conn.id,
              database: db.name,
              schema: schema.name,
              objectName: schema.name,
            })
          }
          icon={<DbObjectIcon kind="schema" />}
          label={schema.name}
          badge={schema.isSystem ? "sys" : undefined}
        />
      </DatabaseContextMenu>

      {schemaExpanded && (
        <div>
          {/* Tables */}
          <TreeRow
            depth={3}
            expanded={Boolean(expandedIds[tablesFolderId]) || Boolean(query)}
            hasChildren={filteredTables.length > 0}
            onToggle={() => onToggleFolder(tablesFolderId)}
            onClick={() => onToggleFolder(tablesFolderId)}
            icon={
              <DbObjectIcon
                kind="folder"
                open={Boolean(expandedIds[tablesFolderId]) || Boolean(query)}
              />
            }
            label="Tables"
            badge={String(filteredTables.length)}
          />
          {(expandedIds[tablesFolderId] || Boolean(query)) &&
            filteredTables.map((tbl) => {
              const tblExpanded = Boolean(expandedIds[tbl.id]);
              const liveCount = conn.isLive
                ? tbl.rowCount
                : (tableRows[`${schema.name}.${tbl.name}`] ?? []).length;
              return (
                <div key={tbl.id}>
                  <DatabaseContextMenu
                    target={{
                      nodeType: "table",
                      connection: conn,
                      database: db.name,
                      schema: schema.name,
                      table: tbl.name,
                      objectName: tbl.name,
                      ddl: tbl.ddl,
                    }}
                  >
                    <TreeRow
                      depth={4}
                      expanded={tblExpanded}
                      hasChildren
                      loading={tbl.isLoading}
                      selected={isSelected(
                        "table",
                        conn.id,
                        db.name,
                        schema.name,
                        tbl.name,
                      )}
                      onToggle={() => onToggleTable(tbl)}
                      onClick={() =>
                        onSelect({
                          type: "table",
                          connectionId: conn.id,
                          database: db.name,
                          schema: schema.name,
                          objectName: tbl.name,
                        })
                      }
                      onDoubleClick={() => onOpenTable(tbl)}
                      icon={<DbObjectIcon kind="table" />}
                      label={tbl.name}
                      badge={String(liveCount)}
                    />
                  </DatabaseContextMenu>

                  {tblExpanded &&
                    tbl.columns.map((col) => (
                      <DatabaseContextMenu
                        key={col.name}
                        target={{
                          nodeType: "column",
                          connection: conn,
                          database: db.name,
                          schema: schema.name,
                          table: tbl.name,
                          column: col.name,
                          objectName: col.name,
                        }}
                      >
                        <TreeRow
                          depth={5}
                          hasChildren={false}
                          selected={isSelected(
                            "column",
                            conn.id,
                            db.name,
                            schema.name,
                            col.name,
                          )}
                          onClick={() =>
                            onSelect({
                              type: "column",
                              connectionId: conn.id,
                              database: db.name,
                              schema: schema.name,
                              tableName: tbl.name,
                              objectName: tbl.name,
                              columnName: col.name,
                            })
                          }
                          icon={
                            <DbObjectIcon
                              kind={
                                col.isPrimaryKey
                                  ? "pk"
                                  : col.isForeignKey
                                    ? "fk"
                                    : "column"
                              }
                            />
                          }
                          label={col.name}
                          badge={col.dataType}
                          mono
                        />
                      </DatabaseContextMenu>
                    ))}
                </div>
              );
            })}

          {/* Views */}
          <TreeRow
            depth={3}
            expanded={Boolean(expandedIds[viewsFolderId])}
            hasChildren={filteredViews.length > 0}
            onToggle={() => onToggleFolder(viewsFolderId)}
            onClick={() => onToggleFolder(viewsFolderId)}
            icon={
              <DbObjectIcon kind="folder" open={Boolean(expandedIds[viewsFolderId])} />
            }
            label="Views"
            badge={String(filteredViews.length)}
          />
          {expandedIds[viewsFolderId] &&
            filteredViews.map((v) => (
              <DatabaseContextMenu
                key={v.id}
                target={{
                  nodeType: "view",
                  connection: conn,
                  database: db.name,
                  schema: schema.name,
                  objectName: v.name,
                  ddl: v.definition,
                }}
              >
                <TreeRow
                  depth={4}
                  hasChildren={false}
                  selected={isSelected("view", conn.id, db.name, schema.name, v.name)}
                  onClick={() =>
                    onSelect({
                      type: "view",
                      connectionId: conn.id,
                      database: db.name,
                      schema: schema.name,
                      objectName: v.name,
                    })
                  }
                  onDoubleClick={() =>
                    onViewDdl(`${schema.name}.${v.name} — View`, v.definition)
                  }
                  icon={<DbObjectIcon kind="view" />}
                  label={v.name}
                />
              </DatabaseContextMenu>
            ))}

          {/* Functions */}
          <TreeRow
            depth={3}
            expanded={Boolean(expandedIds[functionsFolderId])}
            hasChildren={schema.functions.length > 0}
            onToggle={() => onToggleFolder(functionsFolderId)}
            onClick={() => onToggleFolder(functionsFolderId)}
            icon={
              <DbObjectIcon
                kind="folder"
                open={Boolean(expandedIds[functionsFolderId])}
              />
            }
            label="Functions"
            badge={String(schema.functions.length)}
          />
          {expandedIds[functionsFolderId] &&
            schema.functions.map((fn) => (
              <DatabaseContextMenu
                key={fn.id}
                target={{
                  nodeType: "function",
                  connection: conn,
                  database: db.name,
                  schema: schema.name,
                  objectName: fn.name,
                  ddl: fn.definition,
                }}
              >
                <TreeRow
                  depth={4}
                  hasChildren={false}
                  selected={isSelected(
                    "function",
                    conn.id,
                    db.name,
                    schema.name,
                    fn.name,
                  )}
                  onClick={() =>
                    onSelect({
                      type: "function",
                      connectionId: conn.id,
                      database: db.name,
                      schema: schema.name,
                      objectName: fn.name,
                    })
                  }
                  icon={<DbObjectIcon kind="function" />}
                  label={fn.name}
                  badge={fn.returnType}
                />
              </DatabaseContextMenu>
            ))}

          {/* Procedures */}
          <TreeRow
            depth={3}
            expanded={Boolean(expandedIds[proceduresFolderId])}
            hasChildren={schema.procedures.length > 0}
            onToggle={() => onToggleFolder(proceduresFolderId)}
            onClick={() => onToggleFolder(proceduresFolderId)}
            icon={
              <DbObjectIcon
                kind="folder"
                open={Boolean(expandedIds[proceduresFolderId])}
              />
            }
            label="Procedures"
            badge={String(schema.procedures.length)}
          />
          {expandedIds[proceduresFolderId] &&
            schema.procedures.map((proc) => (
              <TreeRow
                key={proc.id}
                depth={4}
                hasChildren={false}
                onClick={() => onViewDdl(`${schema.name}.${proc.name}`, proc.definition)}
                icon={<DbObjectIcon kind="procedure" />}
                label={proc.name}
              />
            ))}

          {/* Sequences */}
          <TreeRow
            depth={3}
            expanded={Boolean(expandedIds[sequencesFolderId])}
            hasChildren={schema.sequences.length > 0}
            onToggle={() => onToggleFolder(sequencesFolderId)}
            onClick={() => onToggleFolder(sequencesFolderId)}
            icon={
              <DbObjectIcon
                kind="folder"
                open={Boolean(expandedIds[sequencesFolderId])}
              />
            }
            label="Sequences"
            badge={String(schema.sequences.length)}
          />
          {expandedIds[sequencesFolderId] &&
            schema.sequences.map((seq) => (
              <TreeRow
                key={seq.id}
                depth={4}
                hasChildren={false}
                icon={<DbObjectIcon kind="sequence" />}
                label={seq.name}
                badge={String(seq.currentValue)}
              />
            ))}

          {/* Types */}
          <TreeRow
            depth={3}
            expanded={Boolean(expandedIds[typesFolderId])}
            hasChildren={schema.types.length > 0}
            onToggle={() => onToggleFolder(typesFolderId)}
            onClick={() => onToggleFolder(typesFolderId)}
            icon={
              <DbObjectIcon kind="folder" open={Boolean(expandedIds[typesFolderId])} />
            }
            label="Types"
            badge={String(schema.types.length)}
          />
          {expandedIds[typesFolderId] &&
            schema.types.map((t) => (
              <TreeRow
                key={t.id}
                depth={4}
                hasChildren={false}
                onClick={() => onViewDdl(`${schema.name}.${t.name}`, t.definition)}
                icon={<DbObjectIcon kind="type" />}
                label={t.name}
                badge={t.kind}
              />
            ))}
        </div>
      )}
    </div>
  );
}

interface TreeRowProps {
  depth: number;
  expanded?: boolean;
  hasChildren: boolean;
  loading?: boolean;
  selected?: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: string;
  badgeSlot?: React.ReactNode;
  mono?: boolean;
  onToggle?: () => void;
  onClick?: () => void;
  onDoubleClick?: () => void;
}

function TreeRow({
  depth,
  expanded,
  hasChildren,
  loading,
  selected,
  icon,
  label,
  badge,
  badgeSlot,
  mono,
  onToggle,
  onClick,
  onDoubleClick,
}: TreeRowProps) {
  return (
    <div
      role="treeitem"
      tabIndex={0}
      aria-selected={selected}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      style={{ paddingLeft: `${depth * 12 + 6}px` }}
      className={cn(
        "group flex h-[22px] cursor-pointer items-center justify-between pr-2 text-[12px] transition-colors",
        selected
          ? "bg-ide-selection text-foreground"
          : "text-foreground/90 hover:bg-ide-hover",
      )}
    >
      <div className="flex min-w-0 items-center gap-1">
        <button
          type="button"
          aria-label={expanded ? `Collapse ${label}` : `Expand ${label}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggle?.();
          }}
          className={cn(
            "text-muted-foreground flex size-3.5 shrink-0 items-center justify-center",
            !hasChildren && "invisible",
          )}
        >
          {loading ? (
            <Loader2 className="text-ide-accent size-3 animate-spin" />
          ) : expanded ? (
            <ChevronDown className="size-3" />
          ) : (
            <ChevronRight className="size-3" />
          )}
        </button>
        {icon}
        <span className={cn("truncate", mono && "font-mono text-[11px]")}>{label}</span>
      </div>
      {badgeSlot
        ? badgeSlot
        : badge && (
            <span className="text-muted-foreground ml-2 shrink-0 font-mono text-[10px]">
              {badge}
            </span>
          )}
    </div>
  );
}
