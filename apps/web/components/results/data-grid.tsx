"use client";

import type { CellValue, QueryResult, RowRecord } from "@datagrip/contracts";
import { flexRender } from "@tanstack/react-table";
import {
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  type LegacyColumnDef,
  useLegacyTable,
} from "@tanstack/react-table/legacy";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Filter,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { downloadFile, toCsv, toExcelHtml, toJson, toTsv } from "@/lib/export";
import { cn } from "@/lib/utils";
import { useConnectionStore } from "@/stores/connection-store";
import { useEditorStore } from "@/stores/editor-store";
import { usePreferencesStore } from "@/stores/preferences-store";

interface DataGridProps {
  result: QueryResult | null;
}

type GridOp =
  | {
      type: "update";
      pkValues: Record<string, CellValue>;
      changes: Record<string, CellValue>;
      expectedValues: Record<string, CellValue>;
    }
  | { type: "insert"; values: Record<string, CellValue> }
  | {
      type: "delete";
      pkValues: Record<string, CellValue>;
      expectedValues: Record<string, CellValue>;
    };

export function DataGrid({ result }: DataGridProps) {
  const { connections, activeDatabase, loadTableColumns } = useConnectionStore();
  const { runQuery, loadResultPage, isLoadingPage } = useEditorStore();
  const gridFontSize = usePreferencesStore((s) => s.gridFontSize);

  const [baseRows] = React.useState<RowRecord[]>(() => result?.rows ?? []);
  const [insertedRows, setInsertedRows] = React.useState<RowRecord[]>([]);
  const [pendingUpdates, setPendingUpdates] = React.useState<
    Record<number, Record<string, CellValue>>
  >({});
  const [pendingDeletes, setPendingDeletes] = React.useState<Record<number, boolean>>({});
  const [globalFilter, setGlobalFilter] = React.useState("");
  const [selectedRows, setSelectedRows] = React.useState<Record<number, boolean>>({});
  const [editingCell, setEditingCell] = React.useState<{
    rowIndex: number;
    colName: string;
    value: string;
  } | null>(null);
  const [applying, setApplying] = React.useState(false);
  const [reviewOpen, setReviewOpen] = React.useState(false);

  const conn = connections.find((c) => c.id === result?.connectionId);
  const tableName = result?.tableName;
  const schemaName = result?.schema || "public";
  const dbName = activeDatabase || conn?.database || "";

  const tableMeta = React.useMemo(() => {
    if (!conn || !tableName) return undefined;
    for (const db of conn.databases) {
      if (dbName && db.name !== dbName) continue;
      const sch = db.schemas.find((s) => s.name === schemaName);
      const tbl = sch?.tables.find((t) => t.name === tableName);
      if (tbl) return tbl;
    }
    return undefined;
  }, [conn, dbName, schemaName, tableName]);

  // Ensure PK metadata is loaded for live tables
  React.useEffect(() => {
    if (
      conn?.isLive &&
      dbName &&
      schemaName &&
      tableName &&
      tableMeta &&
      !tableMeta.columnsLoaded
    ) {
      void loadTableColumns(conn.id, dbName, schemaName, tableName).catch(() => {});
    }
  }, [conn, dbName, schemaName, tableName, tableMeta, loadTableColumns]);

  const pkColumns = React.useMemo(() => {
    if (tableMeta?.columnsLoaded) {
      return tableMeta.columns.filter((c) => c.isPrimaryKey).map((c) => c.name);
    }
    return result?.columns.filter((c) => c.isPrimaryKey).map((c) => c.name) ?? [];
  }, [tableMeta, result]);

  // Combined display rows: insertedRows first, then baseRows with pendingUpdates overlaid
  const displayRows = React.useMemo(() => {
    const mergedBase = baseRows.map((row, idx) =>
      pendingUpdates[idx] ? { ...row, ...pendingUpdates[idx] } : row,
    );
    return [...insertedRows, ...mergedBase];
  }, [insertedRows, baseRows, pendingUpdates]);

  const insertedCount = insertedRows.length;

  const commitCellEdit = React.useCallback(() => {
    if (!editingCell) return;
    const { rowIndex, colName, value } = editingCell;
    const parsed: CellValue =
      value.trim().toUpperCase() === "NULL"
        ? null
        : value === "true"
          ? true
          : value === "false"
            ? false
            : !Number.isNaN(Number(value)) && value.trim() !== ""
              ? Number(value)
              : value;

    if (rowIndex < insertedCount) {
      setInsertedRows((prev) =>
        prev.map((r, i) => (i === rowIndex ? { ...r, [colName]: parsed } : r)),
      );
    } else {
      const baseIdx = rowIndex - insertedCount;
      const origVal = baseRows[baseIdx]?.[colName];
      setPendingUpdates((prev) => {
        const nextRow = { ...(prev[baseIdx] ?? {}) };
        if (origVal === parsed) {
          delete nextRow[colName];
        } else {
          nextRow[colName] = parsed;
        }
        const next = { ...prev };
        if (Object.keys(nextRow).length === 0) delete next[baseIdx];
        else next[baseIdx] = nextRow;
        return next;
      });
    }
    setEditingCell(null);
  }, [editingCell, insertedCount, baseRows]);

  const operations = React.useMemo<GridOp[]>(() => {
    const ops: GridOp[] = [];
    for (const row of insertedRows) {
      ops.push({ type: "insert", values: row });
    }
    for (const [idxStr, changes] of Object.entries(pendingUpdates)) {
      const idx = Number(idxStr);
      if (pendingDeletes[idx]) continue;
      const row = baseRows[idx];
      if (!row) continue;
      const pkValues: Record<string, CellValue> = {};
      for (const pk of pkColumns) pkValues[pk] = row[pk] ?? null;
      const expectedValues: Record<string, CellValue> = {};
      for (const col of Object.keys(changes)) {
        if (col in row) expectedValues[col] = row[col] ?? null;
      }
      ops.push({ type: "update", pkValues, changes, expectedValues });
    }
    for (const idxStr of Object.keys(pendingDeletes)) {
      const idx = Number(idxStr);
      const row = baseRows[idx];
      if (!row) continue;
      const pkValues: Record<string, CellValue> = {};
      for (const pk of pkColumns) pkValues[pk] = row[pk] ?? null;
      const expectedValues: Record<string, CellValue> = {};
      for (const [col, value] of Object.entries(row)) {
        if (value !== undefined) expectedValues[col] = value;
      }
      ops.push({ type: "delete", pkValues, expectedValues });
    }
    return ops;
  }, [insertedRows, pendingUpdates, pendingDeletes, baseRows, pkColumns]);

  const sqlPreview = React.useMemo(() => {
    if (!tableName) return "";
    const tbl = `"${schemaName}"."${tableName}"`;
    const fmtVal = (v: CellValue) =>
      v === null
        ? "NULL"
        : typeof v === "number" || typeof v === "boolean"
          ? String(v)
          : `'${String(v).replace(/'/g, "''")}'`;

    return operations
      .map((op) => {
        if (op.type === "update") {
          const sets = Object.entries(op.changes)
            .map(([k, v]) => `"${k}" = ${fmtVal(v)}`)
            .join(", ");
          const wheres = Object.entries(op.pkValues)
            .map(([k, v]) => `"${k}" = ${fmtVal(v)}`)
            .join(" AND ");
          return `UPDATE ${tbl} SET ${sets} WHERE ${wheres};`;
        }
        if (op.type === "insert") {
          const cols = Object.keys(op.values)
            .map((k) => `"${k}"`)
            .join(", ");
          const vals = Object.values(op.values).map(fmtVal).join(", ");
          return `INSERT INTO ${tbl} (${cols}) VALUES (${vals});`;
        }
        const wheres = Object.entries(op.pkValues)
          .map(([k, v]) => `"${k}" = ${fmtVal(v)}`)
          .join(" AND ");
        return `DELETE FROM ${tbl} WHERE ${wheres};`;
      })
      .join("\n");
  }, [operations, schemaName, tableName]);

  const columns = React.useMemo<LegacyColumnDef<RowRecord>[]>(() => {
    if (!result) return [];

    const selectCol: LegacyColumnDef<RowRecord> = {
      id: "__select",
      size: 36,
      header: () => (
        <div className="flex items-center justify-center">
          <Checkbox
            aria-label="Select all rows"
            checked={
              displayRows.length > 0 &&
              Object.keys(selectedRows).length === displayRows.length
            }
            onCheckedChange={(checked) => {
              if (checked) {
                const all: Record<number, boolean> = {};
                displayRows.forEach((_, idx) => {
                  all[idx] = true;
                });
                setSelectedRows(all);
              } else {
                setSelectedRows({});
              }
            }}
          />
        </div>
      ),
      cell: ({ row }) => (
        <div className="flex items-center justify-center">
          <Checkbox
            aria-label={`Select row ${row.index + 1}`}
            checked={Boolean(selectedRows[row.index])}
            onCheckedChange={(checked) => {
              setSelectedRows((prev) => {
                const next = { ...prev };
                if (checked) next[row.index] = true;
                else delete next[row.index];
                return next;
              });
            }}
          />
        </div>
      ),
    };

    const dataCols: LegacyColumnDef<RowRecord>[] = result.columns.map((col) => {
      const isPk = pkColumns.includes(col.name) || col.isPrimaryKey;
      return {
        accessorKey: col.name,
        id: col.name,
        header: ({ column }) => {
          const sorted = column.getIsSorted();
          return (
            <button
              type="button"
              onClick={() => column.toggleSorting(sorted === "asc")}
              className="flex w-full items-center justify-between gap-1.5 text-left font-mono text-[11px]"
            >
              <div className="flex min-w-0 items-center gap-1">
                {isPk && <KeyRound className="size-3 shrink-0 text-[#E0A84C]" />}
                {col.isForeignKey && !isPk && (
                  <Link2 className="size-3 shrink-0 text-[#4E8AE0]" />
                )}
                <span className="text-foreground truncate font-medium">{col.name}</span>
                <span className="text-muted-foreground shrink-0 text-[10px] font-normal">
                  {col.dataType}
                </span>
              </div>
              {sorted === "asc" ? (
                <ArrowUp className="text-ide-accent size-3 shrink-0" />
              ) : sorted === "desc" ? (
                <ArrowDown className="text-ide-accent size-3 shrink-0" />
              ) : (
                <ArrowUpDown className="size-2.5 shrink-0 opacity-30 group-hover:opacity-70" />
              )}
            </button>
          );
        },
        cell: ({ row }) => {
          const val = row.getValue(col.name) as CellValue;
          const isEditing =
            editingCell?.rowIndex === row.index && editingCell?.colName === col.name;
          const isModified =
            row.index >= insertedCount &&
            Boolean(pendingUpdates[row.index - insertedCount]?.[col.name] !== undefined);

          if (isEditing) {
            return (
              <input
                value={editingCell.value}
                onChange={(e) =>
                  setEditingCell((prev) =>
                    prev ? { ...prev, value: e.target.value } : null,
                  )
                }
                onBlur={commitCellEdit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitCellEdit();
                  if (e.key === "Escape") setEditingCell(null);
                }}
                className="border-ide-accent bg-ide-surface text-foreground h-5 w-full rounded-[2px] border px-1 font-mono text-[11px] outline-none"
              />
            );
          }

          return (
            <button
              type="button"
              onDoubleClick={() =>
                setEditingCell({
                  rowIndex: row.index,
                  colName: col.name,
                  value: val === null || val === undefined ? "NULL" : String(val),
                })
              }
              className={cn(
                "w-full truncate text-left font-mono text-[11px]",
                isModified && "text-ide-amber font-semibold",
              )}
              title={val === null ? "NULL" : String(val)}
            >
              {val === null || val === undefined ? (
                <span className="bg-muted text-muted-foreground rounded-[2px] px-1 py-0.5 text-[10px] italic">
                  &lt;null&gt;
                </span>
              ) : typeof val === "boolean" ? (
                <span className={val ? "text-ide-green" : "text-ide-amber"}>
                  {String(val)}
                </span>
              ) : typeof val === "number" ? (
                <span className="text-[#2AACB8]">{val}</span>
              ) : (
                <span>{String(val)}</span>
              )}
            </button>
          );
        },
      };
    });

    return [selectCol, ...dataCols];
  }, [
    result,
    displayRows,
    selectedRows,
    pkColumns,
    editingCell,
    insertedCount,
    pendingUpdates,
    commitCellEdit,
  ]);

  const table = useLegacyTable({
    data: displayRows,
    columns,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  if (!result) {
    return (
      <div className="text-muted-foreground flex h-full items-center justify-center text-xs">
        Execute a SQL query (Ctrl+Enter) to view results here.
      </div>
    );
  }

  const selectedIndices = Object.keys(selectedRows).map(Number);
  const resultOffset = result.offset ?? 0;
  const resultLimit = result.limit ?? (result.rowCount > 0 ? result.rowCount : 50);
  const pageNumber = Math.floor(resultOffset / Math.max(resultLimit, 1)) + 1;
  const hasPendingChanges = operations.length > 0;
  const canPreviousPage = resultOffset > 0 && !isLoadingPage && !hasPendingChanges;
  const canNextPage = Boolean(result.hasMore) && !isLoadingPage && !hasPendingChanges;
  const pageStart = result.rowCount > 0 ? resultOffset + 1 : resultOffset;
  const pageEnd = resultOffset + result.rowCount;

  const handleAddRow = () => {
    const newRow: RowRecord = {};
    for (const col of result.columns) newRow[col.name] = null;
    setInsertedRows((prev) => [newRow, ...prev]);
    toast.info("Row staged (double-click cells to edit, then Apply Changes)");
  };

  const handleDeleteSelected = () => {
    if (selectedIndices.length === 0) return;
    const nextInserts = [...insertedRows];
    const nextDeletes = { ...pendingDeletes };
    for (const idx of selectedIndices.sort((a, b) => b - a)) {
      if (idx < insertedCount) {
        nextInserts.splice(idx, 1);
      } else {
        nextDeletes[idx - insertedCount] = true;
      }
    }
    setInsertedRows(nextInserts);
    setPendingDeletes(nextDeletes);
    setSelectedRows({});
  };

  const handleRevert = () => {
    setInsertedRows([]);
    setPendingUpdates({});
    setPendingDeletes({});
    toast.info("Reverted pending grid changes");
  };

  const handleApplyChanges = async () => {
    if (!conn || !tableName || operations.length === 0) return;
    setApplying(true);
    try {
      const res = await fetch("/api/db/grid-edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connectionId: conn.id,
          database: dbName,
          schema: schemaName,
          table: tableName,
          operations,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        appliedCount?: number;
        affectedRows?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        toast.error(data.error || "Failed to apply changes");
        return;
      }
      toast.success(
        `Applied ${data.appliedCount ?? operations.length} change(s), ${data.affectedRows ?? data.appliedCount ?? operations.length} row(s) affected`,
      );
      setInsertedRows([]);
      setPendingUpdates({});
      setPendingDeletes({});
      void runQuery(result.query);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save changes");
    } finally {
      setApplying(false);
    }
  };

  const handleCopySelected = () => {
    const targetRows =
      selectedIndices.length > 0
        ? displayRows.filter((_, idx) => selectedRows[idx])
        : displayRows;
    navigator.clipboard.writeText(
      toTsv(
        targetRows,
        result.columns.map((c) => c.name),
      ),
    );
    toast.success(`Copied ${targetRows.length} row(s)`);
  };

  return (
    <div className="bg-ide-surface flex h-full flex-col">
      {/* Grid Toolbar */}
      <div className="border-ide-border bg-ide-panel flex h-7 shrink-0 items-center justify-between border-b px-2 text-xs">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={!canPreviousPage}
            onClick={() => void loadResultPage(Math.max(0, resultOffset - resultLimit))}
            aria-label="Previous Page"
            className="size-5 rounded-[3px]"
          >
            <ChevronLeft className="size-3.5" />
          </Button>
          <span
            className="text-muted-foreground font-mono text-[11px]"
            aria-live="polite"
          >
            {result.paginated
              ? result.rowCount > 0
                ? `Rows ${pageStart}-${pageEnd} (page ${pageNumber})`
                : `No rows on page ${pageNumber}`
              : `${displayRows.length} rows`}
          </span>
          {result.hasMore && (
            <span
              className="text-ide-amber text-[10px]"
              title="Additional rows exist on the database server"
            >
              truncated · more available
            </span>
          )}
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={!canNextPage}
            onClick={() => void loadResultPage(resultOffset + resultLimit)}
            aria-label="Next Page"
            className="size-5 rounded-[3px]"
          >
            {isLoadingPage ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <ChevronRight className="size-3.5" />
            )}
          </Button>

          <div className="bg-ide-border mx-1 h-3.5 w-px" />

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  disabled={!tableName}
                  onClick={handleAddRow}
                  aria-label="Add Row"
                  className="text-muted-foreground hover:text-foreground size-5 rounded-[3px] disabled:opacity-35"
                />
              }
            >
              <Plus className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent>Add Row</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  disabled={selectedIndices.length === 0 || !tableName}
                  onClick={handleDeleteSelected}
                  aria-label="Mark Selected Rows for Deletion"
                  className="text-muted-foreground hover:text-ide-red size-5 rounded-[3px] disabled:opacity-35"
                />
              }
            >
              <Trash2 className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent>Mark Selected Rows for Deletion</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={handleCopySelected}
                  aria-label="Copy Rows (TSV)"
                  className="text-muted-foreground hover:text-foreground size-5 rounded-[3px]"
                />
              }
            >
              <Copy className="size-3" />
            </TooltipTrigger>
            <TooltipContent>Copy Rows (TSV)</TooltipContent>
          </Tooltip>

          <div className="bg-ide-border mx-1 h-3.5 w-px" />

          <div className="border-ide-border bg-ide-surface flex items-center gap-1 rounded-[3px] border px-1.5">
            <Filter className="text-muted-foreground size-3" />
            <Input
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder="Filter rows..."
              className="h-5 w-32 border-0 bg-transparent px-0.5 font-mono text-[11px] shadow-none focus-visible:ring-0 sm:w-44"
            />
          </div>
        </div>

        {/* Right: Pending Changes + Timing + Export */}
        <div className="flex items-center gap-2">
          {operations.length > 0 && (
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="xs"
                onClick={() => setReviewOpen(true)}
                className="h-5.5 gap-1 rounded-[3px] px-1.5 text-[10px]"
              >
                <Code2 className="size-3" />
                Review ({operations.length})
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={handleRevert}
                className="text-ide-amber h-5.5 gap-1 rounded-[3px] px-1.5 text-[10px]"
              >
                <RotateCcw className="size-3" />
                Revert
              </Button>
              <Button
                size="xs"
                disabled={applying}
                onClick={() => void handleApplyChanges()}
                className="bg-ide-green hover:bg-ide-green/90 h-5.5 gap-1 rounded-[3px] px-2 text-[10px] text-white"
              >
                {applying ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Check className="size-3" />
                )}
                Apply
              </Button>
            </div>
          )}

          <span className="text-muted-foreground hidden font-mono text-[11px] sm:inline">
            {result.executionTimeMs} ms
          </span>

          <DropdownMenu>
            <DropdownMenuTrigger className="border-ide-border bg-ide-surface text-foreground hover:bg-ide-hover flex h-5.5 items-center gap-1 rounded-[3px] border px-1.5 text-[11px]">
              <Download className="size-3" />
              <span>Export</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => {
                  downloadFile(
                    toCsv({ ...result, rows: displayRows }),
                    "query_result.csv",
                    "text/csv",
                  );
                  toast.success("Exported CSV");
                }}
              >
                Export as CSV (.csv)
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  downloadFile(
                    toJson({ ...result, rows: displayRows }),
                    "query_result.json",
                    "application/json",
                  );
                  toast.success("Exported JSON");
                }}
              >
                Export as JSON (.json)
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  downloadFile(
                    toExcelHtml({ ...result, rows: displayRows }),
                    "query_result.xls",
                    "application/vnd.ms-excel",
                  );
                  toast.success("Exported Excel (.xls)");
                }}
              >
                Export as Excel (.xls)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Table */}
      <div
        className="min-h-0 flex-1 overflow-auto"
        style={{ fontSize: `${gridFontSize}px` }}
      >
        <table
          className="w-full border-collapse text-left"
          aria-label="Query Results Grid"
        >
          <thead className="bg-ide-panel sticky top-0 z-10">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="border-ide-border border-b">
                <th className="border-ide-border text-muted-foreground w-9 border-r px-2 py-1 text-center font-mono text-[10px] font-normal">
                  #
                </th>
                {headerGroup.headers.map((header) => (
                  <th
                    key={header.id}
                    className="group border-ide-border border-r px-2 py-1 font-medium"
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={result.columns.length + 2}
                  className="text-muted-foreground py-8 text-center text-xs"
                >
                  No rows match the current query or filter.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row, idx) => {
                const isInserted = row.index < insertedCount;
                const isDeleted =
                  row.index >= insertedCount &&
                  Boolean(pendingDeletes[row.index - insertedCount]);
                return (
                  <tr
                    key={row.id}
                    data-row-index={row.index}
                    className={cn(
                      "border-ide-border/60 hover:bg-ide-hover/60 border-b transition-colors",
                      selectedRows[row.index] && "bg-ide-selection/60",
                      isInserted && "bg-ide-green/10",
                      isDeleted && "bg-destructive/15 line-through opacity-65",
                    )}
                  >
                    <td className="border-ide-border/60 text-muted-foreground border-r px-2 py-0.5 text-center font-mono text-[10px]">
                      {isInserted ? "+" : isDeleted ? "−" : idx + 1}
                    </td>
                    {row.getVisibleCells().map((cell) => (
                      <td
                        key={cell.id}
                        data-column={cell.column.id}
                        className="border-ide-border/60 max-w-[280px] border-r px-2 py-0.5"
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Review Generated SQL Dialog */}
      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="border-ide-border bg-ide-panel max-w-xl p-4 text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              Pending Changes ({operations.length})
            </DialogTitle>
          </DialogHeader>
          <pre className="border-ide-border bg-ide-surface text-foreground max-h-72 overflow-auto rounded-[3px] border p-3 font-mono text-[11px]">
            {sqlPreview || "-- No pending SQL changes"}
          </pre>
          <DialogFooter>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setReviewOpen(false)}
              className="h-7 rounded-[3px]"
            >
              Close
            </Button>
            <Button
              size="sm"
              disabled={applying}
              onClick={() => {
                setReviewOpen(false);
                void handleApplyChanges();
              }}
              className="bg-ide-green hover:bg-ide-green/90 h-7 rounded-[3px] text-white"
            >
              Apply Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
