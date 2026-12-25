"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  KeyRound,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { SchemaInfo } from "@/lib/database/adapters/database-adapter";
import { cn } from "@/lib/utils";
import { useConnectionStore } from "@/stores/connection-store";
import type { DatabaseConnection } from "@/types/database";

interface DatabaseSelectorPopoverProps {
  connection: DatabaseConnection;
  visibleCount: number;
  totalCount: number;
}

export function DatabaseSelectorPopover({
  connection,
  visibleCount,
  totalCount,
}: DatabaseSelectorPopoverProps) {
  const { fetchAvailableDatabases, applySelectedDatabases, toggleConnectionStatus } =
    useConnectionStore();

  const [open, setOpen] = React.useState(false);
  const [showPattern, setShowPattern] = React.useState(false);
  const [pattern, setPattern] = React.useState("");
  const [expandedDbs, setExpandedDbs] = React.useState<Record<string, boolean>>({});
  const [schemasByDb, setSchemasByDb] = React.useState<Record<string, SchemaInfo[]>>({});
  const [loadingDb, setLoadingDb] = React.useState<Record<string, boolean>>({});
  const [draftSelected, setDraftSelected] = React.useState<string[]>(
    () => connection.selectedDatabases ?? connection.databases.map((d) => d.name),
  );

  const {
    data: available = [],
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["popover-databases", connection.id, connection.status],
    enabled: open && connection.status === "connected" && Boolean(connection.isLive),
    queryFn: () =>
      fetchAvailableDatabases(connection.id, Boolean(connection.includeTemplates)),
  });

  const filteredList = React.useMemo(() => {
    const q = pattern.trim().toLowerCase();
    const base =
      available.length > 0
        ? available
        : connection.databases.map((d) => ({
            name: d.name,
            owner: d.owner ?? connection.username,
            encoding: d.encoding ?? "UTF8",
            allowConnect: true,
            isTemplate: false,
          }));

    if (!q) return base;
    if (q.includes("*")) {
      const regex = new RegExp(`^${q.replace(/\*/g, ".*")}$`, "i");
      return base.filter((d) => regex.test(d.name));
    }
    return base.filter((d) => d.name.toLowerCase().includes(q));
  }, [available, connection.databases, connection.username, pattern]);

  const allSelected =
    filteredList.length > 0 && filteredList.every((d) => draftSelected.includes(d.name));

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setDraftSelected(
        connection.selectedDatabases ?? connection.databases.map((d) => d.name),
      );
      setOpen(true);
    } else {
      // Apply on click outside (DataGrip behavior: "Press Enter or click outside the list to apply")
      if (connection.status === "connected") {
        applySelectedDatabases(connection.id, draftSelected, available);
      }
      setOpen(false);
    }
  };

  const handleApplyAndClose = () => {
    applySelectedDatabases(connection.id, draftSelected, available);
    setOpen(false);
    toast.success(`Showing ${draftSelected.length} database(s)`);
  };

  const toggleOne = (dbName: string, checked: boolean) => {
    setDraftSelected((prev) =>
      checked ? Array.from(new Set([...prev, dbName])) : prev.filter((n) => n !== dbName),
    );
  };

  const toggleAll = (checked: boolean) => {
    if (checked) {
      const next = new Set(draftSelected);
      for (const d of filteredList) next.add(d.name);
      setDraftSelected(Array.from(next));
    } else {
      const removeSet = new Set(filteredList.map((d) => d.name));
      setDraftSelected((prev) => prev.filter((n) => !removeSet.has(n)));
    }
  };

  const handleExpandDb = async (dbName: string) => {
    const next = !expandedDbs[dbName];
    setExpandedDbs((prev) => ({ ...prev, [dbName]: next }));
    if (
      next &&
      !schemasByDb[dbName] &&
      connection.isLive &&
      connection.status === "connected"
    ) {
      setLoadingDb((prev) => ({ ...prev, [dbName]: true }));
      try {
        const res = await fetch("/api/db/discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            connectionId: connection.id,
            action: "schemas",
            database: dbName,
          }),
        });
        const data = (await res.json()) as { ok: boolean; schemas?: SchemaInfo[] };
        if (res.ok && data.ok && data.schemas) {
          setSchemasByDb((prev) => ({ ...prev, [dbName]: data.schemas! }));
        }
      } catch {
        // ignore schema preview failure
      } finally {
        setLoadingDb((prev) => ({ ...prev, [dbName]: false }));
      }
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        onClick={(e) => e.stopPropagation()}
        className="border-ide-border/70 bg-ide-surface/80 text-muted-foreground hover:border-ide-accent hover:text-foreground ml-2 shrink-0 rounded-[3px] border px-1.5 py-0.5 font-mono text-[10px] transition-colors"
        title="Click to select visible databases"
      >
        {visibleCount} of {totalCount}
      </PopoverTrigger>

      <PopoverContent
        align="start"
        side="right"
        sideOffset={6}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            handleApplyAndClose();
          }
        }}
        className="border-ide-border bg-ide-panel w-[340px] rounded-[4px] p-0 text-xs shadow-2xl"
      >
        {/* Top Toolbar (DataGrip style) */}
        <div className="border-ide-border flex h-8 items-center justify-between border-b px-2.5">
          <span className="text-foreground font-medium">Databases</span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching || connection.status !== "connected"}
              className="text-muted-foreground hover:bg-ide-hover hover:text-foreground flex size-6 items-center justify-center rounded-[3px] disabled:opacity-40"
              title="Refresh Databases"
            >
              <RefreshCw className={cn("size-3.5", isFetching && "animate-spin")} />
            </button>
            <button
              type="button"
              onClick={() => setExpandedDbs({})}
              className="text-muted-foreground hover:bg-ide-hover hover:text-foreground flex size-6 items-center justify-center rounded-[3px]"
              title="Collapse All"
            >
              <ChevronsUpDown className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-muted-foreground hover:bg-ide-hover hover:text-foreground flex size-6 items-center justify-center rounded-[3px]"
              title="Close"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>

        {/* If disconnected, prompt to connect directly */}
        {connection.status !== "connected" ? (
          <div className="flex flex-col items-center justify-center gap-2.5 p-6 text-center">
            <AlertCircle className="text-ide-amber size-5" />
            <div className="text-muted-foreground text-xs">
              <strong className="text-foreground">{connection.name}</strong> is
              disconnected. Connect to discover all server databases.
            </div>
            <Button
              size="sm"
              onClick={() => {
                setOpen(false);
                void toggleConnectionStatus(connection.id);
              }}
              className="h-7 gap-1.5 rounded-[3px]"
            >
              <KeyRound className="size-3.5" />
              Connect &amp; Discover
            </Button>
          </div>
        ) : (
          <>
            {/* All databases + add pattern */}
            <div className="border-ide-border border-b px-2 py-1.5">
              <div className="flex items-center justify-between">
                <div className="text-foreground flex items-center gap-2 pl-4 text-xs">
                  <Checkbox
                    id={`all-dbs-${connection.id}`}
                    checked={allSelected}
                    onCheckedChange={(v) => toggleAll(Boolean(v))}
                  />
                  <label htmlFor={`all-dbs-${connection.id}`} className="cursor-pointer">
                    All databases
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPattern((p) => !p)}
                  className="text-muted-foreground hover:text-foreground text-[11px]"
                >
                  {showPattern ? "hide pattern" : "add pattern"}
                </button>
              </div>
              {showPattern && (
                <div className="mt-1.5 pl-4">
                  <Input
                    autoFocus
                    value={pattern}
                    onChange={(e) => setPattern(e.target.value)}
                    placeholder="Filter pattern (e.g. ak_*)"
                    className="bg-ide-surface h-6 rounded-[3px] font-mono text-[11px]"
                  />
                </div>
              )}
            </div>

            {/* Database Tree Checklist */}
            <ScrollArea className="bg-ide-panel h-[280px]">
              {isLoading ? (
                <div className="text-muted-foreground flex h-full items-center justify-center gap-2 py-12">
                  <Loader2 className="text-ide-accent size-4 animate-spin" />
                  <span>Discovering databases...</span>
                </div>
              ) : error ? (
                <div className="text-destructive p-4 text-center">
                  {error instanceof Error ? error.message : "Failed to load databases"}
                </div>
              ) : (
                <div className="py-1">
                  {/* Default database pinned row */}
                  <div className="hover:bg-ide-hover flex items-center gap-1.5 px-2 py-1">
                    <span className="size-3.5 shrink-0" />
                    <Checkbox
                      checked={draftSelected.includes(connection.database)}
                      onCheckedChange={(v) => toggleOne(connection.database, Boolean(v))}
                    />
                    <span className="text-foreground text-xs">
                      Default database{" "}
                      <span className="text-muted-foreground">
                        ({connection.database})
                      </span>
                    </span>
                  </div>

                  {filteredList.map((db) => {
                    const isDefault = db.name === connection.database;
                    const isExpanded = Boolean(expandedDbs[db.name]);
                    const schemas = schemasByDb[db.name] ?? [];

                    return (
                      <div key={db.name}>
                        <div className="hover:bg-ide-hover flex items-center gap-1.5 px-2 py-1">
                          <button
                            type="button"
                            onClick={() => void handleExpandDb(db.name)}
                            className="text-muted-foreground hover:text-foreground flex size-3.5 shrink-0 items-center justify-center"
                          >
                            {loadingDb[db.name] ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : isExpanded ? (
                              <ChevronDown className="size-3" />
                            ) : (
                              <ChevronRight className="size-3" />
                            )}
                          </button>
                          <Checkbox
                            checked={draftSelected.includes(db.name)}
                            onCheckedChange={(v) => toggleOne(db.name, Boolean(v))}
                          />
                          <span className="text-foreground truncate font-mono text-xs">
                            {db.name}
                          </span>
                          {isDefault && (
                            <span className="text-muted-foreground ml-1 text-[11px]">
                              (Default database)
                            </span>
                          )}
                        </div>

                        {isExpanded && (
                          <div className="pr-2 pb-1 pl-9">
                            {schemas.length === 0 ? (
                              <div className="text-muted-foreground py-0.5 text-[11px] italic">
                                No schemas loaded
                              </div>
                            ) : (
                              schemas.map((s) => (
                                <div
                                  key={s.name}
                                  className="text-muted-foreground py-0.5 font-mono text-[11px]"
                                >
                                  {s.name}
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </ScrollArea>

            {/* Footer Hint */}
            <div className="border-ide-border text-muted-foreground flex items-center justify-between border-t px-2.5 py-1.5 text-[11px]">
              <span>Press Enter or click outside the list to apply</span>
              <Button
                type="button"
                size="xs"
                onClick={handleApplyAndClose}
                className="h-5.5 rounded-[3px] px-2 text-[11px]"
              >
                Apply
              </Button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
