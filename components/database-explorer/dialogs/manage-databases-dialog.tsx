"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  Database,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useConnectionStore } from "@/stores/connection-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

export function ManageDatabasesDialog() {
  const { manageDatabasesDialog, closeManageDatabasesDialog } = useWorkspaceStore();
  const {
    connections,
    fetchAvailableDatabases,
    applySelectedDatabases,
    toggleConnectionStatus,
  } = useConnectionStore();

  const conn = connections.find((c) => c.id === manageDatabasesDialog.connectionId);

  const [filterText, setFilterText] = React.useState("");
  const [includeTemplates, setIncludeTemplates] = React.useState(false);
  const [draftSelected, setDraftSelected] = React.useState<string[]>(() =>
    conn ? (conn.selectedDatabases ?? conn.databases.map((d) => d.name)) : [],
  );

  const {
    data: available = [],
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["manage-databases", conn?.id, includeTemplates],
    enabled: Boolean(
      manageDatabasesDialog.open && conn?.isLive && conn?.status === "connected",
    ),
    queryFn: async () => {
      if (!conn) return [];
      return fetchAvailableDatabases(conn.id, includeTemplates);
    },
  });

  const filteredList = React.useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return available;
    if (q.includes("*")) {
      const regex = new RegExp(`^${q.replace(/\*/g, ".*")}$`, "i");
      return available.filter((d) => regex.test(d.name));
    }
    return available.filter((d) => d.name.toLowerCase().includes(q));
  }, [available, filterText]);

  // Sort default database first, then alphabetical
  const sortedList = React.useMemo(() => {
    const defaultDb = conn?.database;
    return [...filteredList].sort((a, b) => {
      if (a.name === defaultDb) return -1;
      if (b.name === defaultDb) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [filteredList, conn?.database]);

  const allFilteredSelected =
    sortedList.length > 0 && sortedList.every((d) => draftSelected.includes(d.name));

  const toggleAll = (checked: boolean) => {
    if (checked) {
      const next = new Set(draftSelected);
      for (const d of sortedList) next.add(d.name);
      setDraftSelected(Array.from(next));
    } else {
      const removeSet = new Set(sortedList.map((d) => d.name));
      setDraftSelected((prev) => prev.filter((name) => !removeSet.has(name)));
    }
  };

  const toggleOne = (dbName: string, checked: boolean) => {
    setDraftSelected((prev) =>
      checked ? Array.from(new Set([...prev, dbName])) : prev.filter((n) => n !== dbName),
    );
  };

  const handleApply = () => {
    if (!conn) return;
    applySelectedDatabases(conn.id, draftSelected, available);
    toast.success(`Updated visible databases (${draftSelected.length} selected)`);
    closeManageDatabasesDialog();
  };

  return (
    <Dialog
      open={manageDatabasesDialog.open}
      onOpenChange={(open) => !open && closeManageDatabasesDialog()}
    >
      <DialogContent className="border-ide-border bg-ide-panel max-w-lg p-4 text-xs">
        <DialogHeader>
          <div className="flex items-center justify-between pr-6">
            <div>
              <DialogTitle className="text-sm font-semibold">
                Manage Databases — {conn?.name}
              </DialogTitle>
              <DialogDescription className="text-muted-foreground text-xs">
                Select which databases from this server appear in Database Explorer.
              </DialogDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={isFetching || !conn?.isLive}
              onClick={() => void refetch()}
              className="h-6 gap-1 rounded-[3px]"
            >
              <RefreshCw className={`size-3 ${isFetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
        </DialogHeader>

        {/* Filter & All Databases */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="border-ide-border bg-ide-surface flex flex-1 items-center gap-1.5 rounded-[3px] border px-2">
              <Search className="text-muted-foreground size-3.5" />
              <Input
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter by name or pattern (e.g. ak_*)"
                className="h-7 border-0 bg-transparent px-0 text-xs shadow-none focus-visible:ring-0"
              />
            </div>

            {conn?.engine === "postgresql" && (
              <div className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
                <Checkbox
                  id="manage-db-templates"
                  checked={includeTemplates}
                  onCheckedChange={(v) => setIncludeTemplates(Boolean(v))}
                />
                <label htmlFor="manage-db-templates" className="cursor-pointer">
                  Templates
                </label>
              </div>
            )}
          </div>

          <div className="border-ide-border bg-ide-surface flex items-center justify-between rounded-[3px] border px-2.5 py-1.5">
            <div className="text-foreground flex items-center gap-2 font-medium">
              <Checkbox
                id="manage-db-all"
                checked={allFilteredSelected}
                onCheckedChange={(v) => toggleAll(Boolean(v))}
              />
              <label htmlFor="manage-db-all" className="cursor-pointer">
                All databases ({sortedList.length})
              </label>
            </div>
            <span className="text-muted-foreground font-mono text-[11px]">
              {draftSelected.length} selected
            </span>
          </div>
        </div>

        {/* Database Checklist */}
        <ScrollArea className="border-ide-border bg-ide-surface h-64 rounded-[3px] border">
          {conn?.status !== "connected" ? (
            <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-2.5 p-6 text-center">
              <AlertCircle className="text-ide-amber size-5" />
              <p>
                Connect to &ldquo;{conn?.name}&rdquo; first to discover server databases.
              </p>
              {conn && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    closeManageDatabasesDialog();
                    void toggleConnectionStatus(conn.id);
                  }}
                  className="h-7 gap-1.5 rounded-[3px]"
                >
                  <KeyRound className="size-3.5" />
                  Connect &amp; Discover
                </Button>
              )}
            </div>
          ) : isLoading ? (
            <div className="text-muted-foreground flex h-full items-center justify-center gap-2">
              <Loader2 className="text-ide-accent size-4 animate-spin" />
              <span>Discovering databases on {conn.host}...</span>
            </div>
          ) : error ? (
            <div className="text-destructive flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
              <AlertCircle className="size-5" />
              <p>
                {error instanceof Error ? error.message : "Failed to fetch databases"}
              </p>
            </div>
          ) : sortedList.length === 0 ? (
            <div className="text-muted-foreground flex h-full items-center justify-center">
              No databases match the current filter.
            </div>
          ) : (
            <div className="divide-ide-border/50 divide-y">
              {sortedList.map((db) => {
                const isDefault = db.name === conn?.database;
                const checked = draftSelected.includes(db.name);
                const cbId = `manage-db-item-${db.name}`;
                return (
                  <div
                    key={db.name}
                    className="hover:bg-ide-hover flex items-center justify-between px-2.5 py-1.5 transition-colors"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Checkbox
                        id={cbId}
                        checked={checked}
                        onCheckedChange={(v) => toggleOne(db.name, Boolean(v))}
                      />
                      <Database className="size-3.5 shrink-0 text-[#57965C]" />
                      <label
                        htmlFor={cbId}
                        className="text-foreground cursor-pointer truncate font-mono text-xs"
                      >
                        {db.name}
                      </label>
                      {isDefault && (
                        <Badge
                          variant="secondary"
                          className="h-4 rounded-[2px] px-1 text-[10px] font-normal"
                        >
                          Default
                        </Badge>
                      )}
                      {db.isTemplate && (
                        <Badge
                          variant="outline"
                          className="h-4 rounded-[2px] px-1 text-[10px] font-normal"
                        >
                          Template
                        </Badge>
                      )}
                    </div>
                    <div className="text-muted-foreground ml-2 flex shrink-0 items-center gap-2 font-mono text-[10px]">
                      <span>{db.owner}</span>
                      <span>{db.encoding}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>

        <DialogFooter className="border-ide-border border-t pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={closeManageDatabasesDialog}
            className="h-7 rounded-[3px]"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleApply}
            disabled={isLoading}
            className="h-7 rounded-[3px]"
          >
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
