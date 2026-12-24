"use client";

import { AlertTriangle, Loader2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useConnectionStore } from "@/stores/connection-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

export function DropDatabaseDialog() {
  const { dropDatabaseDialog, closeDropDatabaseDialog } = useWorkspaceStore();
  const { connections, dropDatabase } = useConnectionStore();

  const [typedName, setTypedName] = React.useState("");
  const [dropping, setDropping] = React.useState(false);

  const conn = connections.find((c) => c.id === dropDatabaseDialog.connectionId);
  const dbName = dropDatabaseDialog.databaseName;
  const isMaintenanceDb = conn?.database === dbName;
  const matches = typedName.trim() === dbName && !isMaintenanceDb;

  const handleDrop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conn || !matches) return;
    setDropping(true);
    try {
      await dropDatabase(conn.id, dbName);
      toast.success(`Dropped database "${dbName}"`);
      closeDropDatabaseDialog();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : `Failed to drop database "${dbName}"`,
      );
    } finally {
      setDropping(false);
    }
  };

  return (
    <Dialog
      open={dropDatabaseDialog.open}
      onOpenChange={(open) => !open && closeDropDatabaseDialog()}
    >
      <DialogContent className="border-ide-border bg-ide-panel max-w-md p-4 text-xs">
        <DialogHeader>
          <DialogTitle className="text-destructive flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle className="size-4" />
            Drop Database &ldquo;{dbName}&rdquo;
          </DialogTitle>
          <DialogDescription className="text-muted-foreground text-xs">
            This permanently deletes the database{" "}
            <strong className="text-foreground font-mono">{dbName}</strong> and all of its
            schemas, tables, and data on{" "}
            <strong className="text-foreground">{conn?.name}</strong>. This action cannot
            be undone.
          </DialogDescription>
        </DialogHeader>

        {isMaintenanceDb ? (
          <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-[3px] border p-3 text-xs">
            Cannot drop the configured initial/maintenance database (<code>{dbName}</code>
            ). Connect using a different maintenance database (such as{" "}
            <code>postgres</code>) to drop this database.
          </div>
        ) : (
          <form onSubmit={handleDrop} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="confirm-drop-db" className="text-[11px]">
                Type{" "}
                <span className="text-foreground font-mono font-semibold">{dbName}</span>{" "}
                to confirm:
              </Label>
              <Input
                id="confirm-drop-db"
                autoFocus
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder={dbName}
                className="bg-ide-surface h-7 rounded-[3px] font-mono text-xs"
              />
            </div>

            <DialogFooter className="border-ide-border border-t pt-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={closeDropDatabaseDialog}
                className="h-7 rounded-[3px]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                size="sm"
                disabled={!matches || dropping}
                className="h-7 rounded-[3px]"
              >
                {dropping && <Loader2 className="mr-1.5 size-3 animate-spin" />}
                Drop Database
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
