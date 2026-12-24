"use client"

import * as React from "react"
import { Copy } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useWorkspaceStore } from "@/stores/workspace-store"

export function DdlDialog() {
  const { ddlDialogState, closeDdlDialog } = useWorkspaceStore()

  return (
    <Dialog open={ddlDialogState.open} onOpenChange={(open) => !open && closeDdlDialog()}>
      <DialogContent className="max-w-2xl border-ide-border bg-ide-panel p-4">
        <DialogHeader>
          <DialogTitle className="font-mono text-xs font-semibold">
            {ddlDialogState.title}
          </DialogTitle>
        </DialogHeader>
        <pre className="max-h-[400px] overflow-auto rounded-[3px] border border-ide-border bg-ide-surface p-3 font-mono text-xs leading-relaxed text-foreground">
          {ddlDialogState.ddl}
        </pre>
        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              navigator.clipboard.writeText(ddlDialogState.ddl)
              toast.success("DDL copied to clipboard")
            }}
            className="h-7 gap-1.5 rounded-[3px] text-xs"
          >
            <Copy className="size-3.5" />
            Copy DDL
          </Button>
          <Button size="sm" onClick={closeDdlDialog} className="h-7 rounded-[3px] text-xs">
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
