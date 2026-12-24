"use client";

import { Loader2, Plus, Trash2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

interface DesignerColumn {
  id: string;
  name: string;
  dataType: string;
  length: string;
  nullable: boolean;
  primaryKey: boolean;
  unique: boolean;
  autoIncrement: boolean;
  defaultValue: string;
}

const PG_TYPES = [
  "int4",
  "int8",
  "serial",
  "bigserial",
  "varchar",
  "text",
  "bool",
  "numeric",
  "date",
  "timestamptz",
  "uuid",
  "jsonb",
];
const MYSQL_TYPES = [
  "INT",
  "BIGINT",
  "VARCHAR",
  "TEXT",
  "TINYINT(1)",
  "DECIMAL",
  "DATE",
  "DATETIME",
  "TIMESTAMP",
  "JSON",
];

export function TableDesignerDialog() {
  const { tableDesignerDialog, closeTableDesigner } = useWorkspaceStore();
  const { connections, loadSchemaObjects } = useConnectionStore();

  const conn = connections.find((c) => c.id === tableDesignerDialog.connectionId);
  const isMysql = conn?.engine === "mysql" || conn?.engine === "mariadb";
  const typeOptions = isMysql ? MYSQL_TYPES : PG_TYPES;

  const [tableName, setTableName] = React.useState(
    tableDesignerDialog.tableName || "new_table",
  );
  const [columns, setColumns] = React.useState<DesignerColumn[]>([
    {
      id: "c1",
      name: "id",
      dataType: isMysql ? "INT" : "serial",
      length: "",
      nullable: false,
      primaryKey: true,
      unique: false,
      autoIncrement: isMysql,
      defaultValue: "",
    },
    {
      id: "c2",
      name: "name",
      dataType: isMysql ? "VARCHAR" : "varchar",
      length: "128",
      nullable: false,
      primaryKey: false,
      unique: false,
      autoIncrement: false,
      defaultValue: "",
    },
  ]);
  const [submitting, setSubmitting] = React.useState(false);

  const ddlPreview = React.useMemo(() => {
    const q = (id: string) => (isMysql ? `\`${id}\`` : `"${id}"`);
    const tblRef = `${q(tableDesignerDialog.schema)}.${q(tableName || "new_table")}`;
    const lines = columns.map((c) => {
      const typeStr =
        c.length &&
        (c.dataType.toLowerCase() === "varchar" ||
          c.dataType.toLowerCase() === "numeric" ||
          c.dataType.toLowerCase() === "decimal")
          ? `${c.dataType}(${c.length})`
          : c.dataType;
      const parts = [`  ${q(c.name || "col")} ${typeStr}`];
      if (c.autoIncrement && isMysql) parts.push("AUTO_INCREMENT");
      if (!c.nullable) parts.push("NOT NULL");
      if (c.unique && !c.primaryKey) parts.push("UNIQUE");
      if (c.defaultValue.trim()) parts.push(`DEFAULT ${c.defaultValue.trim()}`);
      return parts.join(" ");
    });
    const pks = columns.filter((c) => c.primaryKey).map((c) => q(c.name));
    if (pks.length > 0) {
      lines.push(`  PRIMARY KEY (${pks.join(", ")})`);
    }
    return `CREATE TABLE ${tblRef} (\n${lines.join(",\n")}\n);`;
  }, [columns, isMysql, tableDesignerDialog.schema, tableName]);

  const addColumn = () => {
    setColumns((prev) => [
      ...prev,
      {
        id: `c-${Date.now()}`,
        name: `col_${prev.length + 1}`,
        dataType: isMysql ? "VARCHAR" : "text",
        length: isMysql ? "255" : "",
        nullable: true,
        primaryKey: false,
        unique: false,
        autoIncrement: false,
        defaultValue: "",
      },
    ]);
  };

  const updateCol = (id: string, patch: Partial<DesignerColumn>) => {
    setColumns((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const removeCol = (id: string) => {
    setColumns((prev) => prev.filter((c) => c.id !== id));
  };

  const handleCreate = async () => {
    if (!conn || !tableName.trim() || columns.length === 0) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/db/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connectionId: conn.id,
          database: tableDesignerDialog.database,
          schema: tableDesignerDialog.schema,
          sql: ddlPreview,
        }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        toast.error(data.error || "Failed to create table");
        return;
      }
      await loadSchemaObjects(
        conn.id,
        tableDesignerDialog.database,
        tableDesignerDialog.schema,
      );
      toast.success(`Created table "${tableDesignerDialog.schema}.${tableName}"`);
      closeTableDesigner();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Create table failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={tableDesignerDialog.open}
      onOpenChange={(open) => !open && closeTableDesigner()}
    >
      <DialogContent className="border-ide-border bg-ide-panel max-w-3xl p-4 text-xs">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">
            Table Designer — {tableDesignerDialog.schema}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex items-end gap-3">
            <div className="flex-1 space-y-1">
              <Label htmlFor="table-designer-name" className="text-[11px]">
                Table Name
              </Label>
              <Input
                id="table-designer-name"
                value={tableName}
                onChange={(e) => setTableName(e.target.value)}
                className="bg-ide-surface h-7 rounded-[3px] font-mono text-xs"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addColumn}
              className="h-7 gap-1 rounded-[3px]"
            >
              <Plus className="size-3.5" />
              Add Column
            </Button>
          </div>

          <ScrollArea className="border-ide-border bg-ide-surface h-48 rounded-[3px] border">
            <table className="w-full text-left text-[11px]">
              <thead className="border-ide-border bg-ide-panel text-muted-foreground border-b">
                <tr>
                  <th className="px-2 py-1">Name</th>
                  <th className="px-2 py-1">Type</th>
                  <th className="w-16 px-2 py-1">Len</th>
                  <th className="px-2 py-1 text-center">PK</th>
                  <th className="px-2 py-1 text-center">Null</th>
                  <th className="px-2 py-1 text-center">UQ</th>
                  <th className="px-2 py-1">Default</th>
                  <th className="w-8 px-1 py-1" />
                </tr>
              </thead>
              <tbody className="divide-ide-border/50 divide-y">
                {columns.map((col) => (
                  <tr key={col.id}>
                    <td className="p-1">
                      <Input
                        value={col.name}
                        onChange={(e) => updateCol(col.id, { name: e.target.value })}
                        className="bg-ide-panel h-6 rounded-[2px] font-mono text-[11px]"
                      />
                    </td>
                    <td className="p-1">
                      <Select
                        value={col.dataType}
                        onValueChange={(v) => v && updateCol(col.id, { dataType: v })}
                      >
                        <SelectTrigger className="bg-ide-panel h-6 rounded-[2px] font-mono text-[11px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {typeOptions.map((t) => (
                            <SelectItem key={t} value={t}>
                              {t}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="p-1">
                      <Input
                        value={col.length}
                        onChange={(e) => updateCol(col.id, { length: e.target.value })}
                        placeholder="—"
                        className="bg-ide-panel h-6 rounded-[2px] font-mono text-[11px]"
                      />
                    </td>
                    <td className="p-1 text-center">
                      <Checkbox
                        checked={col.primaryKey}
                        onCheckedChange={(v) =>
                          updateCol(col.id, {
                            primaryKey: Boolean(v),
                            nullable: v ? false : col.nullable,
                          })
                        }
                      />
                    </td>
                    <td className="p-1 text-center">
                      <Checkbox
                        checked={col.nullable}
                        disabled={col.primaryKey}
                        onCheckedChange={(v) =>
                          updateCol(col.id, { nullable: Boolean(v) })
                        }
                      />
                    </td>
                    <td className="p-1 text-center">
                      <Checkbox
                        checked={col.unique}
                        onCheckedChange={(v) => updateCol(col.id, { unique: Boolean(v) })}
                      />
                    </td>
                    <td className="p-1">
                      <Input
                        value={col.defaultValue}
                        onChange={(e) =>
                          updateCol(col.id, { defaultValue: e.target.value })
                        }
                        placeholder="NULL"
                        className="bg-ide-panel h-6 rounded-[2px] font-mono text-[11px]"
                      />
                    </td>
                    <td className="p-1 text-center">
                      <button
                        type="button"
                        onClick={() => removeCol(col.id)}
                        disabled={columns.length <= 1}
                        className="text-muted-foreground hover:text-destructive disabled:opacity-30"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollArea>

          <div className="space-y-1">
            <Label className="text-muted-foreground text-[11px]">DDL Preview</Label>
            <pre className="border-ide-border bg-ide-surface text-foreground max-h-32 overflow-auto rounded-[3px] border p-2 font-mono text-[11px]">
              {ddlPreview}
            </pre>
          </div>
        </div>

        <DialogFooter className="border-ide-border border-t pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={closeTableDesigner}
            className="h-7 rounded-[3px]"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={submitting}
            onClick={() => void handleCreate()}
            className="h-7 rounded-[3px]"
          >
            {submitting && <Loader2 className="mr-1.5 size-3 animate-spin" />}
            Execute DDL
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
