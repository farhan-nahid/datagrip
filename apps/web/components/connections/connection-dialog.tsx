"use client";

import type { DatabaseEngine, SslMode } from "@datagrip/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import * as React from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useConnectionStore } from "@/stores/connection-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

const connectionSchema = z.object({
  name: z.string().min(1, "Connection name is required"),
  engine: z.enum(["postgresql", "mysql", "mariadb", "sqlite", "mssql", "mongodb"]),
  host: z.string().min(1, "Host is required"),
  port: z.number().int().min(0).max(65535),
  database: z.string().min(1, "Initial database is required"),
  username: z.string().min(1, "Username is required"),
  password: z.string().optional(),
  sslMode: z.enum(["disable", "require", "verify-ca", "verify-full"]),
  connectionUrl: z.string().optional(),
  color: z.string().min(4),
});

type ConnectionFormValues = z.infer<typeof connectionSchema>;

const DEFAULT_PORTS: Record<DatabaseEngine, number> = {
  postgresql: 5432,
  mysql: 3306,
  mariadb: 3306,
  sqlite: 0,
  mssql: 1433,
  mongodb: 27017,
};

const COLOR_SWATCHES = ["#3574F0", "#57965C", "#E0A84C", "#E5534B", "#C792EA", "#2AACB8"];

export function ConnectionDialog() {
  const { connectionDialogOpen, editingConnectionId, closeConnectionDialog } =
    useWorkspaceStore();
  const { connections, connectLiveServer, addConnection, updateConnection } =
    useConnectionStore();

  const [testing, setTesting] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [testResult, setTestResult] = React.useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const editingConn = editingConnectionId
    ? connections.find((c) => c.id === editingConnectionId)
    : null;

  const form = useForm<ConnectionFormValues>({
    resolver: zodResolver(connectionSchema),
    defaultValues: {
      name: "Local PostgreSQL",
      engine: "postgresql",
      host: "localhost",
      port: 5432,
      database: "postgres",
      username: "postgres",
      password: "",
      sslMode: "disable",
      connectionUrl: "",
      color: "#3574F0",
    },
  });

  React.useEffect(() => {
    setTestResult(null);
    if (editingConn) {
      form.reset({
        name: editingConn.name,
        engine: editingConn.engine,
        host: editingConn.host,
        port: editingConn.port,
        database: editingConn.database,
        username: editingConn.username,
        password: "",
        sslMode: editingConn.sslMode,
        connectionUrl: editingConn.connectionUrl ?? "",
        color: editingConn.color,
      });
    } else {
      form.reset({
        name: "Local PostgreSQL",
        engine: "postgresql",
        host: "localhost",
        port: 5432,
        database: "postgres",
        username: "postgres",
        password: "",
        sslMode: "disable",
        connectionUrl: "",
        color: "#3574F0",
      });
    }
  }, [editingConn, connectionDialogOpen, form]);

  const handleTestConnection = async () => {
    const valid = await form.trigger(["host", "database", "username"]);
    if (!valid) return;
    const values = form.getValues();
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/db/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test",
          config: {
            id: editingConn?.id ?? `test-${Date.now()}`,
            ...values,
          },
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        version?: string;
        latencyMs?: number;
        error?: string;
      };
      if (res.ok && data.ok) {
        setTestResult({
          ok: true,
          message: `Connected (${data.version}, ${data.latencyMs} ms)`,
        });
        toast.success(`Connection succeeded: ${data.version}`);
      } else {
        setTestResult({ ok: false, message: data.error || "Connection failed" });
        toast.error(data.error || "Connection test failed");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error";
      setTestResult({ ok: false, message: msg });
      toast.error(msg);
    } finally {
      setTesting(false);
    }
  };

  const onSubmit = async (values: ConnectionFormValues) => {
    if (
      values.engine === "postgresql" ||
      values.engine === "mysql" ||
      values.engine === "mariadb"
    ) {
      setSaving(true);
      const res = await connectLiveServer({
        ...values,
        id: editingConn?.id,
      });
      setSaving(false);
      if (res.ok && res.connection) {
        toast.success(
          `Connected to "${values.name}" — discovered ${res.connection.databases.length} database(s)`,
        );
        closeConnectionDialog();
        return;
      }
      toast.error(res.error || "Could not connect to database server");
      setTestResult({ ok: false, message: res.error || "Connection failed" });
      return;
    }

    if (editingConn) {
      updateConnection(editingConn.id, values);
      toast.success(`Updated "${values.name}"`);
    } else {
      addConnection(values);
      toast.success(`Connected to "${values.name}"`);
    }
    closeConnectionDialog();
  };

  const currentEngine = form.watch("engine");
  const currentColor = form.watch("color");

  return (
    <Dialog
      open={connectionDialogOpen}
      onOpenChange={(open) => !open && closeConnectionDialog()}
    >
      <DialogContent className="border-ide-border bg-ide-panel max-w-lg p-4 text-xs">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">
            {editingConn
              ? `Data Source: ${editingConn.name}`
              : "New Data Source Connection"}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground text-xs">
            Connect to a PostgreSQL or MySQL server to automatically discover all
            accessible databases.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1">
              <Label htmlFor="conn-name" className="text-[11px]">
                Connection Name
              </Label>
              <Input
                id="conn-name"
                {...form.register("name")}
                className="bg-ide-surface h-7 rounded-[3px] text-xs"
              />
              {form.formState.errors.name && (
                <p className="text-destructive text-[10px]">
                  {form.formState.errors.name.message}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-[11px]">Driver / Engine</Label>
              <Select
                value={currentEngine}
                onValueChange={(val) => {
                  if (!val) return;
                  const eng = val as DatabaseEngine;
                  form.setValue("engine", eng);
                  form.setValue("port", DEFAULT_PORTS[eng]);
                  if (eng === "mysql" || eng === "mariadb") {
                    form.setValue("database", "mysql");
                    form.setValue("username", "root");
                  } else if (eng === "postgresql") {
                    form.setValue("database", "postgres");
                    form.setValue("username", "postgres");
                  }
                }}
              >
                <SelectTrigger
                  aria-label="Driver / Engine"
                  className="bg-ide-surface h-7 rounded-[3px] text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="postgresql">PostgreSQL</SelectItem>
                  <SelectItem value="mysql">MySQL</SelectItem>
                  <SelectItem value="mariadb">MariaDB</SelectItem>
                  <SelectItem value="sqlite">SQLite</SelectItem>
                  <SelectItem value="mssql">SQL Server</SelectItem>
                  <SelectItem value="mongodb">MongoDB</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3">
            <div className="col-span-3 space-y-1">
              <Label htmlFor="conn-host" className="text-[11px]">
                Host
              </Label>
              <Input
                id="conn-host"
                {...form.register("host")}
                className="bg-ide-surface h-7 rounded-[3px] font-mono text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="conn-port" className="text-[11px]">
                Port
              </Label>
              <Input
                id="conn-port"
                type="number"
                {...form.register("port", { valueAsNumber: true })}
                className="bg-ide-surface h-7 rounded-[3px] font-mono text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="conn-db" className="text-[11px]">
                Initial / Maintenance Database
              </Label>
              <Input
                id="conn-db"
                {...form.register("database")}
                placeholder="postgres"
                className="bg-ide-surface h-7 rounded-[3px] font-mono text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[11px]">SSL Mode</Label>
              <Select
                value={form.watch("sslMode")}
                onValueChange={(val) => {
                  if (val) form.setValue("sslMode", val as SslMode);
                }}
              >
                <SelectTrigger
                  aria-label="Driver / Engine"
                  className="bg-ide-surface h-7 rounded-[3px] text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="disable">disable</SelectItem>
                  <SelectItem value="require">require</SelectItem>
                  <SelectItem value="verify-ca">verify-ca</SelectItem>
                  <SelectItem value="verify-full">verify-full</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="conn-user" className="text-[11px]">
                Username
              </Label>
              <Input
                id="conn-user"
                {...form.register("username")}
                className="bg-ide-surface h-7 rounded-[3px] font-mono text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="conn-pass" className="text-[11px]">
                Password
              </Label>
              <Input
                id="conn-pass"
                type="password"
                placeholder={editingConn ? "Leave blank to keep existing" : "••••••••"}
                {...form.register("password")}
                className="bg-ide-surface h-7 rounded-[3px] font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="conn-url" className="text-[11px]">
              Connection URL (optional)
            </Label>
            <Input
              id="conn-url"
              placeholder={`${currentEngine}://user@host:port/database`}
              {...form.register("connectionUrl")}
              className="bg-ide-surface h-7 rounded-[3px] font-mono text-xs"
            />
          </div>

          {testResult && (
            <div
              className={`flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1.5 text-[11px] ${
                testResult.ok
                  ? "border-ide-green/40 bg-ide-green/10 text-ide-green"
                  : "border-destructive/40 bg-destructive/10 text-destructive"
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="size-3.5 shrink-0" />
              ) : (
                <AlertCircle className="size-3.5 shrink-0" />
              )}
              <span className="truncate">{testResult.message}</span>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground text-[11px]">Color Tag:</span>
              <div className="flex items-center gap-1.5">
                {COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    aria-label={`Select color ${swatch}`}
                    onClick={() => form.setValue("color", swatch)}
                    className={`size-4 rounded-full border-2 ${
                      currentColor === swatch
                        ? "border-foreground scale-110"
                        : "border-transparent"
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                ))}
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleTestConnection}
              disabled={testing || saving}
              className="h-7 rounded-[3px]"
            >
              {testing && <Loader2 className="mr-1.5 size-3 animate-spin" />}
              Test Connection
            </Button>
          </div>

          <DialogFooter className="border-ide-border border-t pt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={closeConnectionDialog}
              className="h-7 rounded-[3px]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving}
              className="h-7 rounded-[3px]"
            >
              {saving && <Loader2 className="mr-1.5 size-3 animate-spin" />}
              {editingConn ? "Save & Reconnect" : "Connect & Discover"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
