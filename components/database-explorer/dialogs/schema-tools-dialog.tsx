"use client";

import { GitCompare, KeyRound, Share2, Table2 } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useConnectionStore } from "@/stores/connection-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

export function SchemaToolsDialog() {
  const { schemaToolsDialog, closeSchemaToolsDialog } = useWorkspaceStore();
  const { connections } = useConnectionStore();

  const conn = connections.find((c) => c.id === schemaToolsDialog.connectionId);
  const db = conn?.databases.find((d) => d.name === schemaToolsDialog.database);
  const schemas = db?.schemas ?? [];
  const currentSchema =
    schemas.find((s) => s.name === schemaToolsDialog.schema) ?? schemas[0];
  const [targetSchemaName, setTargetSchemaName] = React.useState(
    schemas.find((s) => s.name !== currentSchema?.name)?.name ??
      currentSchema?.name ??
      "",
  );

  const targetSchema = schemas.find((s) => s.name === targetSchemaName);

  return (
    <Dialog
      open={schemaToolsDialog.open}
      onOpenChange={(open) => !open && closeSchemaToolsDialog()}
    >
      <DialogContent className="border-ide-border bg-ide-panel max-w-3xl p-4 text-xs">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            {schemaToolsDialog.mode === "diagram" ? (
              <>
                <Share2 className="text-ide-accent size-4" />
                ER Diagram — {schemaToolsDialog.database}.{schemaToolsDialog.schema}
              </>
            ) : (
              <>
                <GitCompare className="text-ide-accent size-4" />
                Compare Schema Structure — {schemaToolsDialog.database}
              </>
            )}
          </DialogTitle>
        </DialogHeader>

        {schemaToolsDialog.mode === "diagram" ? (
          <ScrollArea className="border-ide-border bg-ide-surface h-[380px] rounded-[3px] border p-3">
            {!currentSchema || currentSchema.tables.length === 0 ? (
              <div className="text-muted-foreground py-12 text-center">
                Expand the schema in Database Explorer first to load tables for the
                diagram.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {currentSchema.tables.map((tbl) => (
                  <div
                    key={tbl.id}
                    className="border-ide-border bg-ide-panel rounded-[3px] border shadow-xs"
                  >
                    <div className="border-ide-border bg-ide-hover/60 text-foreground flex items-center gap-1.5 border-b px-2.5 py-1.5 font-mono font-semibold">
                      <Table2 className="size-3.5 text-[#6897BB]" />
                      <span className="truncate">{tbl.name}</span>
                    </div>
                    <div className="divide-ide-border/40 divide-y px-2.5 py-1 font-mono text-[11px]">
                      {tbl.columns.length === 0 ? (
                        <div className="text-muted-foreground py-1 text-[10px] italic">
                          Expand table to load columns
                        </div>
                      ) : (
                        tbl.columns.map((col) => (
                          <div
                            key={col.name}
                            className="flex items-center justify-between py-0.5"
                          >
                            <span className="flex items-center gap-1 truncate">
                              {col.isPrimaryKey && (
                                <KeyRound className="size-2.5 text-[#E0A84C]" />
                              )}
                              {col.name}
                            </span>
                            <span className="text-muted-foreground ml-2 text-[10px]">
                              {col.dataType}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="border-ide-border bg-ide-surface rounded-[3px] border px-2.5 py-1 font-mono">
                Source: {currentSchema?.name ?? "—"} ({currentSchema?.tables.length ?? 0}{" "}
                tables)
              </div>
              <span className="text-muted-foreground">vs</span>
              <Select
                value={targetSchemaName}
                onValueChange={(v) => v && setTargetSchemaName(v)}
              >
                <SelectTrigger className="bg-ide-surface h-7 w-48 rounded-[3px] font-mono text-xs">
                  <SelectValue placeholder="Target schema" />
                </SelectTrigger>
                <SelectContent>
                  {schemas.map((s) => (
                    <SelectItem key={s.id} value={s.name}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <ScrollArea className="border-ide-border bg-ide-surface h-72 rounded-[3px] border p-3 font-mono text-[11px]">
              {!currentSchema || !targetSchema ? (
                <div className="text-muted-foreground py-8 text-center">
                  Load at least two schemas in the database to compare.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {currentSchema.tables.map((srcTbl) => {
                    const match = targetSchema.tables.find((t) => t.name === srcTbl.name);
                    return (
                      <div
                        key={srcTbl.id}
                        className="border-ide-border/60 flex items-center justify-between rounded-[2px] border px-2.5 py-1"
                      >
                        <span>{srcTbl.name}</span>
                        {match ? (
                          <span className="text-ide-green">
                            Present in both ({srcTbl.columns.length} vs{" "}
                            {match.columns.length} cols)
                          </span>
                        ) : (
                          <span className="text-ide-amber">
                            Missing in {targetSchema.name}
                          </span>
                        )}
                      </div>
                    );
                  })}
                  {targetSchema.tables
                    .filter((t) => !currentSchema.tables.some((s) => s.name === t.name))
                    .map((extra) => (
                      <div
                        key={extra.id}
                        className="border-ide-border/60 flex items-center justify-between rounded-[2px] border px-2.5 py-1"
                      >
                        <span>{extra.name}</span>
                        <span className="text-ide-accent">
                          Only in {targetSchema.name}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </ScrollArea>
          </div>
        )}

        <DialogFooter>
          <Button
            size="sm"
            onClick={closeSchemaToolsDialog}
            className="h-7 rounded-[3px]"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
