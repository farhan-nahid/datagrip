"use client"

import * as React from "react"
import {
  AlignLeft,
  ChevronDown,
  GitBranch,
  GitCommitHorizontal,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Square,
  Workflow,
} from "lucide-react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useConnectionStore } from "@/stores/connection-store"
import { useEditorStore } from "@/stores/editor-store"
import { usePreferencesStore } from "@/stores/preferences-store"
import { useWorkspaceStore } from "@/stores/workspace-store"

interface EditorToolbarProps {
  onExecuteSelected?: () => void
}

export function EditorToolbar({ onExecuteSelected }: EditorToolbarProps) {
  const { connections, activeConnectionId } = useConnectionStore()
  const {
    tabs,
    activeTabId,
    isExecuting,
    transactionMode,
    activeTransactionId,
    runQuery,
    stopExecution,
    formatActiveTab,
    setTransactionMode,
    commitTransaction,
    rollbackTransaction,
  } = useEditorStore()
  const { setActiveBottomTab } = useWorkspaceStore()
  const { editorFontSize, increaseEditorFontSize, decreaseEditorFontSize } =
    usePreferencesStore()
  const [confirmExplainAnalyze, setConfirmExplainAnalyze] = React.useState(false)

  const activeTab = tabs.find((t) => t.id === activeTabId)
  const conn =
    connections.find((c) => c.id === (activeTab?.connectionId ?? activeConnectionId)) ??
    connections[0]

  return (
    <div className="flex h-7 w-full shrink-0 items-center justify-between border-b border-ide-border bg-ide-surface px-2 text-xs">
      <div className="flex items-center gap-0.5">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  if (onExecuteSelected) {
                    onExecuteSelected()
                  } else {
                    runQuery()
                  }
                  setActiveBottomTab("results")
                }}
                className="h-5.5 gap-1 rounded-[3px] px-1.5 text-ide-green hover:bg-ide-hover hover:text-ide-green"
              />
            }
          >
            <Play className="size-3 fill-current" />
            <span>Run</span>
          </TooltipTrigger>
          <TooltipContent>Execute Statement / Selection (Ctrl+Enter)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="xs"
                disabled={!isExecuting}
                onClick={stopExecution}
                aria-label="Stop Execution"
                className="h-5.5 rounded-[3px] px-1.5 text-ide-red hover:bg-ide-hover hover:text-ide-red disabled:opacity-35"
              />
            }
          >
            <Square className="size-2.5 fill-current" />
          </TooltipTrigger>
          <TooltipContent>Stop Execution</TooltipContent>
        </Tooltip>

        <div className="mx-1 h-3.5 w-px bg-ide-border" />

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  runQuery(undefined, "explain")
                  setActiveBottomTab("plan")
                }}
                className="h-5.5 gap-1 rounded-[3px] px-1.5 text-muted-foreground hover:bg-ide-hover hover:text-foreground"
              />
            }
          >
            <Workflow className="size-3" />
            <span className="hidden sm:inline">Explain</span>
          </TooltipTrigger>
          <TooltipContent>Explain Plan</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setConfirmExplainAnalyze(true)}
                className="hidden h-5.5 gap-1 rounded-[3px] px-1.5 text-muted-foreground hover:bg-ide-hover hover:text-foreground md:inline-flex"
              />
            }
          >
            <GitBranch className="size-3" />
            <span>Explain Analyze</span>
          </TooltipTrigger>
          <TooltipContent>Explain Analyze (executes query)</TooltipContent>
        </Tooltip>

        <AlertDialog open={confirmExplainAnalyze} onOpenChange={setConfirmExplainAnalyze}>
          <AlertDialogContent className="max-w-md border-ide-border bg-ide-panel p-4 text-xs">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-sm font-semibold">
                Run EXPLAIN ANALYZE?
              </AlertDialogTitle>
              <AlertDialogDescription className="text-xs text-muted-foreground">
                EXPLAIN ANALYZE actually executes the SQL statement on the database server.
                Statements with side effects (INSERT, UPDATE, DELETE) will modify data unless wrapped in a rolled-back transaction.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel size="sm" className="h-7 rounded-[3px]">
                Cancel
              </AlertDialogCancel>
              <AlertDialogAction
                size="sm"
                onClick={() => {
                  setConfirmExplainAnalyze(false)
                  void runQuery(undefined, "explain_analyze")
                  setActiveBottomTab("plan")
                }}
                className="h-7 rounded-[3px]"
              >
                Execute EXPLAIN ANALYZE
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <div className="mx-1 h-3.5 w-px bg-ide-border" />

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  formatActiveTab()
                  toast.success("SQL formatted")
                }}
                className="h-5.5 gap-1 rounded-[3px] px-1.5 text-muted-foreground hover:bg-ide-hover hover:text-foreground"
              />
            }
          >
            <AlignLeft className="size-3" />
            <span className="hidden sm:inline">Format</span>
          </TooltipTrigger>
          <TooltipContent>Format SQL (Ctrl+Alt+L)</TooltipContent>
        </Tooltip>

        <div className="mx-1 h-3.5 w-px bg-ide-border" />

        {/* Tx Controls */}
        <DropdownMenu>
          <DropdownMenuTrigger className="flex h-5.5 items-center gap-1 rounded-[3px] px-1.5 text-[11px] text-muted-foreground hover:bg-ide-hover hover:text-foreground">
            <span>Tx: {transactionMode === "auto" ? "Auto" : "Manual"}</span>
            <ChevronDown className="size-3" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={() => void setTransactionMode("auto")}>
              Auto Commit
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void setTransactionMode("manual")}>
              Manual Commit
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                disabled={!activeTransactionId}
                aria-label="Commit Transaction"
                onClick={async () => {
                  const ok = await commitTransaction()
                  if (ok) toast.success("Transaction committed")
                  else toast.error("Commit failed")
                }}
                className="size-5.5 rounded-[3px]"
              />
            }
          >
            <GitCommitHorizontal className="size-3 text-ide-green" />
          </TooltipTrigger>
          <TooltipContent>Commit</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                disabled={!activeTransactionId}
                aria-label="Rollback Transaction"
                onClick={async () => {
                  const ok = await rollbackTransaction()
                  if (ok) toast.info("Transaction rolled back")
                  else toast.error("Rollback failed")
                }}
                className="size-5.5 rounded-[3px]"
              />
            }
          >
            <RotateCcw className="size-3 text-ide-amber" />
          </TooltipTrigger>
          <TooltipContent>Rollback</TooltipContent>
        </Tooltip>
      </div>

      {/* Right: Font Size + Dialect & Schema indicator */}
      <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
        <div className="hidden items-center gap-0.5 rounded-[3px] border border-ide-border bg-ide-panel px-1 sm:flex">
          <button
            type="button"
            onClick={decreaseEditorFontSize}
            className="p-0.5 hover:text-foreground"
            title="Decrease Editor Font Size"
          >
            <Minus className="size-2.5" />
          </button>
          <span className="px-1 text-[10px] text-foreground">{editorFontSize}px</span>
          <button
            type="button"
            onClick={increaseEditorFontSize}
            className="p-0.5 hover:text-foreground"
            title="Increase Editor Font Size"
          >
            <Plus className="size-2.5" />
          </button>
        </div>

        {conn && (
          <span className="flex items-center gap-1.5">
            <span
              className="size-1.5 rounded-full"
              style={{ backgroundColor: conn.color }}
            />
            <span className="hidden sm:inline">{conn.database}</span>
            <span>@{activeTab?.schema ?? "public"}</span>
          </span>
        )}
      </div>
    </div>
  )
}
