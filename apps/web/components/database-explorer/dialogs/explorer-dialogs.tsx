"use client";

import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ObjectProperties } from "@/lib/database/adapters/database-adapter";
import { useConnectionStore } from "@/stores/connection-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

export function ExplorerDialogs() {
  const { createObjectDialog, renameObjectDialog } = useWorkspaceStore();
  return (
    <>
      <DatabasePropertiesDialog />
      <CreateObjectDialog
        key={`create-${createObjectDialog.open}-${createObjectDialog.kind}`}
      />
      <RenameObjectDialog
        key={`rename-${renameObjectDialog.open}-${renameObjectDialog.oldName}`}
      />
      <ConfirmationDialog />
    </>
  );
}

function DatabasePropertiesDialog() {
  const { propertiesDialog, closePropertiesDialog } = useWorkspaceStore();
  const { connections } = useConnectionStore();

  const conn = connections.find((c) => c.id === propertiesDialog.connectionId);

  const { data: liveProps, isLoading: loading } = useQuery({
    queryKey: [
      "object-properties",
      propertiesDialog.connectionId,
      propertiesDialog.object,
    ],
    enabled: Boolean(propertiesDialog.open && propertiesDialog.object && conn?.isLive),
    queryFn: async () => {
      const res = await fetch("/api/db/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connectionId: propertiesDialog.connectionId,
          action: "properties",
          object: propertiesDialog.object,
        }),
      });
      const data = (await res.json()) as { ok: boolean; properties?: ObjectProperties };
      return data.properties ?? null;
    },
  });

  const fallbackProps: ObjectProperties | null = React.useMemo(() => {
    if (!propertiesDialog.open || !propertiesDialog.object || !conn || conn.isLive)
      return null;
    const obj = propertiesDialog.object;
    const dbMeta = conn.databases.find((d) => d.name === (obj.database ?? obj.name));
    return {
      name: obj.name,
      type: `${conn.engine.toUpperCase()} ${obj.type}`,
      owner: dbMeta?.owner ?? conn.username,
      encoding: dbMeta?.encoding ?? "UTF8",
      sizeBytes: dbMeta?.sizeBytes,
      extra: {
        Host: conn.host,
        Port: conn.port,
        Database: obj.database ?? conn.database,
      },
    };
  }, [propertiesDialog, conn]);

  const props = conn?.isLive ? (liveProps ?? null) : fallbackProps;

  return (
    <Dialog
      open={propertiesDialog.open}
      onOpenChange={(open) => !open && closePropertiesDialog()}
    >
      <DialogContent className="border-ide-border bg-ide-panel max-w-md p-4 text-xs">
        <DialogHeader>
          <DialogTitle className="font-mono text-xs font-semibold">
            Properties — {propertiesDialog.object?.name}
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="text-muted-foreground flex items-center justify-center py-8">
            <Loader2 className="mr-2 size-4 animate-spin" />
            Loading metadata...
          </div>
        ) : props ? (
          <div className="border-ide-border bg-ide-surface space-y-2 rounded-[3px] border p-3 font-mono text-[11px]">
            <PropRow label="Name" value={props.name} />
            <PropRow label="Type" value={props.type} />
            {props.owner && <PropRow label="Owner" value={props.owner} />}
            {props.encoding && <PropRow label="Encoding" value={props.encoding} />}
            {props.sizeBytes !== undefined && (
              <PropRow label="Size" value={`${Math.round(props.sizeBytes / 1024)} KB`} />
            )}
            {Object.entries(props.extra).map(([k, v]) => (
              <PropRow key={k} label={k} value={String(v)} />
            ))}
          </div>
        ) : null}

        <DialogFooter>
          <Button
            size="sm"
            onClick={closePropertiesDialog}
            className="h-7 rounded-[3px] text-xs"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PropRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-ide-border/40 flex items-center justify-between border-b py-1 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground">{value}</span>
    </div>
  );
}

function CreateObjectDialog() {
  const { createObjectDialog, closeCreateObjectDialog } = useWorkspaceStore();
  const { createDatabase, createSchema, createTable } = useConnectionStore();
  const [name, setName] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      if (createObjectDialog.kind === "database") {
        await createDatabase(createObjectDialog.connectionId, name.trim());
      } else if (createObjectDialog.kind === "schema" && createObjectDialog.database) {
        await createSchema(
          createObjectDialog.connectionId,
          createObjectDialog.database,
          name.trim(),
        );
      } else if (
        createObjectDialog.kind === "table" &&
        createObjectDialog.database &&
        createObjectDialog.schema
      ) {
        await createTable(
          createObjectDialog.connectionId,
          createObjectDialog.database,
          createObjectDialog.schema,
          name.trim(),
        );
      }
      toast.success(`Created ${createObjectDialog.kind} "${name.trim()}"`);
      closeCreateObjectDialog();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Create failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={createObjectDialog.open}
      onOpenChange={(open) => !open && closeCreateObjectDialog()}
    >
      <DialogContent className="border-ide-border bg-ide-panel max-w-sm p-4 text-xs">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold capitalize">
            Create {createObjectDialog.kind}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="create-obj-name" className="text-[11px]">
              Name
            </Label>
            <Input
              id="create-obj-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`new_${createObjectDialog.kind}`}
              className="bg-ide-surface h-7 rounded-[3px] font-mono text-xs"
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={closeCreateObjectDialog}
              className="h-7 rounded-[3px]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="h-7 rounded-[3px]"
            >
              {submitting && <Loader2 className="mr-1.5 size-3 animate-spin" />}
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RenameObjectDialog() {
  const { renameObjectDialog, closeRenameObjectDialog } = useWorkspaceStore();
  const { renameConnection, renameDatabase, renameSchema, renameTable, renameColumn } =
    useConnectionStore();
  const [name, setName] = React.useState(renameObjectDialog.oldName);
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed === renameObjectDialog.oldName) {
      closeRenameObjectDialog();
      return;
    }
    setSubmitting(true);
    try {
      const { kind, connectionId, database, schema, table, oldName } = renameObjectDialog;
      if (kind === "datasource") {
        renameConnection(connectionId, trimmed);
      } else if (kind === "database") {
        await renameDatabase(connectionId, oldName, trimmed);
      } else if (kind === "schema" && database) {
        await renameSchema(connectionId, database, oldName, trimmed);
      } else if (kind === "table" && database && schema) {
        await renameTable(connectionId, database, schema, oldName, trimmed);
      } else if (kind === "column" && database && schema && table) {
        await renameColumn(connectionId, database, schema, table, oldName, trimmed);
      }
      toast.success(`Renamed to "${trimmed}"`);
      closeRenameObjectDialog();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Rename failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={renameObjectDialog.open}
      onOpenChange={(open) => !open && closeRenameObjectDialog()}
    >
      <DialogContent className="border-ide-border bg-ide-panel max-w-sm p-4 text-xs">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold capitalize">
            Rename {renameObjectDialog.kind}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="rename-obj-name" className="text-[11px]">
              New Name
            </Label>
            <Input
              id="rename-obj-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="bg-ide-surface h-7 rounded-[3px] font-mono text-xs"
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={closeRenameObjectDialog}
              className="h-7 rounded-[3px]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="h-7 rounded-[3px]"
            >
              {submitting && <Loader2 className="mr-1.5 size-3 animate-spin" />}
              Rename
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmationDialog() {
  const { confirmDialog, closeConfirmDialog } = useWorkspaceStore();
  const [running, setRunning] = React.useState(false);

  const handleConfirm = async () => {
    if (!confirmDialog.onConfirm) return;
    setRunning(true);
    try {
      await confirmDialog.onConfirm();
      closeConfirmDialog();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setRunning(false);
    }
  };

  return (
    <AlertDialog
      open={confirmDialog.open}
      onOpenChange={(open) => !open && closeConfirmDialog()}
    >
      <AlertDialogContent className="border-ide-border bg-ide-panel max-w-md p-4 text-xs">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-sm font-semibold">
            {confirmDialog.title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-muted-foreground text-xs">
            {confirmDialog.description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel size="sm" className="h-7 rounded-[3px]">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            size="sm"
            variant={confirmDialog.destructive ? "destructive" : "default"}
            onClick={handleConfirm}
            disabled={running}
            className="h-7 rounded-[3px]"
          >
            {running && <Loader2 className="mr-1.5 size-3 animate-spin" />}
            {confirmDialog.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
