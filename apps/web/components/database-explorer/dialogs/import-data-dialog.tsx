"use client";

import type { CellValue } from "@datagrip/contracts";
import { Loader2, Upload } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useWorkspaceStore } from "@/stores/workspace-store";

function parseCsvText(text: string): Record<string, CellValue>[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  return lines.slice(1).map((line) => {
    const vals = line.split(",").map((v) => v.trim().replace(/^"|"$/g, ""));
    const row: Record<string, CellValue> = {};
    headers.forEach((h, i) => {
      const raw = vals[i] ?? "";
      row[h] = raw === "" || raw.toUpperCase() === "NULL" ? null : raw;
    });
    return row;
  });
}

export function ImportDataDialog() {
  const { importDataDialog, closeImportDataDialog } = useWorkspaceStore();
  const [rawText, setRawText] = React.useState("");
  const [importing, setImporting] = React.useState(false);

  const parsedRows = React.useMemo(() => {
    if (!rawText.trim()) return [];
    try {
      if (importDataDialog.format === "json") {
        const parsed = JSON.parse(rawText) as unknown;
        return Array.isArray(parsed) ? (parsed as Record<string, CellValue>[]) : [];
      }
      return parseCsvText(rawText);
    } catch {
      return [];
    }
  }, [rawText, importDataDialog.format]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setRawText(content);
  };

  const handleImport = async () => {
    if (parsedRows.length === 0) return;
    setImporting(true);
    try {
      const operations = parsedRows.slice(0, 500).map((values) => ({
        type: "insert" as const,
        values,
      }));
      const res = await fetch("/api/db/grid-edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connectionId: importDataDialog.connectionId,
          database: importDataDialog.database,
          schema: importDataDialog.schema,
          table: importDataDialog.tableName,
          operations,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        appliedCount?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        toast.error(data.error || "Import failed");
        return;
      }
      toast.success(`Imported ${data.appliedCount ?? operations.length} row(s)`);
      closeImportDataDialog();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed");
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog
      open={importDataDialog.open}
      onOpenChange={(open) => !open && closeImportDataDialog()}
    >
      <DialogContent className="border-ide-border bg-ide-panel max-w-xl p-4 text-xs">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">
            Import {importDataDialog.format.toUpperCase()} into {importDataDialog.schema}.
            {importDataDialog.tableName}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground text-xs">
            Upload a file or paste {importDataDialog.format.toUpperCase()} records. Column
            names must match table columns.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <label className="border-ide-border bg-ide-surface hover:bg-ide-hover flex cursor-pointer items-center gap-1.5 rounded-[3px] border px-2.5 py-1 text-xs">
              <Upload className="size-3.5" />
              <span>Choose {importDataDialog.format.toUpperCase()} File</span>
              <input
                type="file"
                accept={importDataDialog.format === "json" ? ".json" : ".csv,.txt"}
                onChange={(e) => void handleFile(e)}
                className="hidden"
              />
            </label>
            <span className="text-muted-foreground font-mono text-[11px]">
              {parsedRows.length} row(s) detected
            </span>
          </div>

          <div className="space-y-1">
            <Label className="text-[11px]">Raw Data</Label>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={5}
              placeholder={
                importDataDialog.format === "json"
                  ? '[{"name": "Alice"}]'
                  : "name,email\nAlice,alice@example.com"
              }
              className="border-ide-border bg-ide-surface text-foreground w-full rounded-[3px] border p-2 font-mono text-[11px] outline-none"
            />
          </div>

          {parsedRows.length > 0 && (
            <div className="space-y-1">
              <Label className="text-muted-foreground text-[11px]">
                Preview (first {Math.min(5, parsedRows.length)} rows)
              </Label>
              <ScrollArea className="border-ide-border bg-ide-surface max-h-32 rounded-[3px] border p-2 font-mono text-[11px]">
                <pre>{JSON.stringify(parsedRows.slice(0, 5), null, 2)}</pre>
              </ScrollArea>
            </div>
          )}
        </div>

        <DialogFooter className="border-ide-border border-t pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={closeImportDataDialog}
            className="h-7 rounded-[3px]"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={parsedRows.length === 0 || importing}
            onClick={() => void handleImport()}
            className="h-7 rounded-[3px]"
          >
            {importing && <Loader2 className="mr-1.5 size-3 animate-spin" />}
            Import {parsedRows.length > 0 ? `(${parsedRows.length})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
