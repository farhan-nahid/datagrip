"use client"

import * as React from "react"
import { AlertCircle, KeyRound, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useConnectionStore } from "@/stores/connection-store"
import { useWorkspaceStore } from "@/stores/workspace-store"

export function ReconnectPasswordDialog() {
  const { reconnectDialog, closeReconnectDialog } = useWorkspaceStore()
  const { connections, connectLiveServer } = useConnectionStore()

  const conn = connections.find((c) => c.id === reconnectDialog.connectionId)
  const [password, setPassword] = React.useState("")
  const [connecting, setConnecting] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!conn) return
    setConnecting(true)
    setErrorMsg(null)

    const res = await connectLiveServer({
      ...conn,
      password,
    })

    setConnecting(false)
    if (res.ok) {
      toast.success(`Authenticated & reconnected to "${conn.name}"`)
      closeReconnectDialog()
      return
    }
    setErrorMsg(res.error || "Authentication failed")
  }

  return (
    <Dialog
      open={reconnectDialog.open}
      onOpenChange={(open) => !open && closeReconnectDialog()}
    >
      <DialogContent className="max-w-sm border-ide-border bg-ide-panel p-4 text-xs">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <KeyRound className="size-4 text-ide-accent" />
            Authenticate — {conn?.name}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Passwords are never stored in browser storage. Re-enter the password for{" "}
            <span className="font-mono text-foreground">{conn?.username}@{conn?.host}</span> to reconnect.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="reconnect-password" className="text-[11px]">
              Password
            </Label>
            <Input
              id="reconnect-password"
              type="password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter database password"
              className="h-7 rounded-[3px] bg-ide-surface font-mono text-xs"
            />
          </div>

          {errorMsg && (
            <div className="flex items-center gap-1.5 rounded-[3px] border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">
              <AlertCircle className="size-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <DialogFooter className="border-t border-ide-border pt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={closeReconnectDialog}
              className="h-7 rounded-[3px]"
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={connecting} className="h-7 rounded-[3px]">
              {connecting && <Loader2 className="mr-1.5 size-3 animate-spin" />}
              Connect
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
