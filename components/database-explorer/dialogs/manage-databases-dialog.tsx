"use client"

import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import {
  AlertCircle,
  Database,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useConnectionStore } from "@/stores/connection-store"
import { useWorkspaceStore } from "@/stores/workspace-store"

export function ManageDatabasesDialog() {
  const { manageDatabasesDialog, closeManageDatabasesDialog } = useWorkspaceStore()
  const { connections, fetchAvailableDatabases, applySelectedDatabases, toggleConnectionStatus } =
    useConnectionStore()

  const conn = connections.find((c) => c.id === manageDatabasesDialog.connectionId)

  const [filterText, setFilterText] = React.useState("")
  const [includeTemplates, setIncludeTemplates] = React.useState(false)
  const [draftSelected, setDraftSelected] = React.useState<string[]>(() =>
    conn ? conn.selectedDatabases ?? conn.databases.map((d) => d.name) : []
  )

  const {
    data: available = [],
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["manage-databases", conn?.id, includeTemplates],
    enabled: Boolean(manageDatabasesDialog.open && conn?.isLive && conn?.status === "connected"),
    queryFn: async () => {
      if (!conn) return []
      return fetchAvailableDatabases(conn.id, includeTemplates)
    },
  })

  const filteredList = React.useMemo(() => {
    const q = filterText.trim().toLowerCase()
    if (!q) return available
    if (q.includes("*")) {
      const regex = new RegExp(`^${q.replace(/\*/g, ".*")}$`, "i")
      return available.filter((d) => regex.test(d.name))
    }
    return available.filter((d) => d.name.toLowerCase().includes(q))
  }, [available, filterText])

  // Sort default database first, then alphabetical
  const sortedList = React.useMemo(() => {
    const defaultDb = conn?.database
    return [...filteredList].sort((a, b) => {
      if (a.name === defaultDb) return -1
      if (b.name === defaultDb) return 1
      return a.name.localeCompare(b.name)
    })
  }, [filteredList, conn?.database])

  const allFilteredSelected =
    sortedList.length > 0 && sortedList.every((d) => draftSelected.includes(d.name))

  const toggleAll = (checked: boolean) => {
    if (checked) {
      const next = new Set(draftSelected)
      for (const d of sortedList) next.add(d.name)
      setDraftSelected(Array.from(next))
    } else {
      const removeSet = new Set(sortedList.map((d) => d.name))
      setDraftSelected((prev) => prev.filter((name) => !removeSet.has(name)))
    }
  }

  const toggleOne = (dbName: string, checked: boolean) => {
    setDraftSelected((prev) =>
      checked ? Array.from(new Set([...prev, dbName])) : prev.filter((n) => n !== dbName)
    )
  }

  const handleApply = () => {
    if (!conn) return
    applySelectedDatabases(conn.id, draftSelected, available)
    toast.success(`Updated visible databases (${draftSelected.length} selected)`)
    closeManageDatabasesDialog()
  }

  return (
    <Dialog
      open={manageDatabasesDialog.open}
      onOpenChange={(open) => !open && closeManageDatabasesDialog()}
    >
      <DialogContent className="max-w-lg border-ide-border bg-ide-panel p-4 text-xs">
        <DialogHeader>
          <div className="flex items-center justify-between pr-6">
            <div>
              <DialogTitle className="text-sm font-semibold">
                Manage Databases — {conn?.name}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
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
            <div className="flex flex-1 items-center gap-1.5 rounded-[3px] border border-ide-border bg-ide-surface px-2">
              <Search className="size-3.5 text-muted-foreground" />
              <Input
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter by name or pattern (e.g. ak_*)"
                className="h-7 border-0 bg-transparent px-0 text-xs shadow-none focus-visible:ring-0"
              />
            </div>

            {conn?.engine === "postgresql" && (
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                <Checkbox
                  checked={includeTemplates}
                  onCheckedChange={(v) => setIncludeTemplates(Boolean(v))}
                />
                <span>Templates</span>
              </label>
            )}
          </div>

          <div className="flex items-center justify-between rounded-[3px] border border-ide-border bg-ide-surface px-2.5 py-1.5">
            <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
              <Checkbox
                checked={allFilteredSelected}
                onCheckedChange={(v) => toggleAll(Boolean(v))}
              />
              <span>All databases ({sortedList.length})</span>
            </label>
            <span className="font-mono text-[11px] text-muted-foreground">
              {draftSelected.length} selected
            </span>
          </div>
        </div>

        {/* Database Checklist */}
        <ScrollArea className="h-64 rounded-[3px] border border-ide-border bg-ide-surface">
          {conn?.status !== "connected" ? (
            <div className="flex h-full flex-col items-center justify-center gap-2.5 p-6 text-center text-muted-foreground">
              <AlertCircle className="size-5 text-ide-amber" />
              <p>Connect to &ldquo;{conn?.name}&rdquo; first to discover server databases.</p>
              {conn && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    closeManageDatabasesDialog()
                    void toggleConnectionStatus(conn.id)
                  }}
                  className="h-7 gap-1.5 rounded-[3px]"
                >
                  <KeyRound className="size-3.5" />
                  Connect &amp; Discover
                </Button>
              )}
            </div>
          ) : isLoading ? (
            <div className="flex h-full items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-ide-accent" />
              <span>Discovering databases on {conn.host}...</span>
            </div>
          ) : error ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-destructive">
              <AlertCircle className="size-5" />
              <p>{error instanceof Error ? error.message : "Failed to fetch databases"}</p>
            </div>
          ) : sortedList.length === 0 ? (
            <div className="flex h-full items-center justify-center text-muted-foreground">
              No databases match the current filter.
            </div>
          ) : (
            <div className="divide-y divide-ide-border/50">
              {sortedList.map((db) => {
                const isDefault = db.name === conn?.database
                const checked = draftSelected.includes(db.name)
                return (
                  <label
                    key={db.name}
                    className="flex cursor-pointer items-center justify-between px-2.5 py-1.5 transition-colors hover:bg-ide-hover"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) => toggleOne(db.name, Boolean(v))}
                      />
                      <Database className="size-3.5 shrink-0 text-[#57965C]" />
                      <span className="truncate font-mono text-xs text-foreground">
                        {db.name}
                      </span>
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
                    <div className="ml-2 flex shrink-0 items-center gap-2 font-mono text-[10px] text-muted-foreground">
                      <span>{db.owner}</span>
                      <span>{db.encoding}</span>
                    </div>
                  </label>
                )
              })}
            </div>
          )}
        </ScrollArea>

        <DialogFooter className="border-t border-ide-border pt-3">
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
  )
}
