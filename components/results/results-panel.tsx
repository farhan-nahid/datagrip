"use client"

import * as React from "react"
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Plug,
  PlugZap,
  Table2,
  TerminalSquare,
  Trash2,
  Workflow,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { DataGrid } from "@/components/results/data-grid"
import { ExplainPlanView } from "@/components/results/explain-plan-view"
import { EngineIcon } from "@/components/shared/db-icon"
import { cn } from "@/lib/utils"
import { useConnectionStore } from "@/stores/connection-store"
import { useEditorStore } from "@/stores/editor-store"
import { useWorkspaceStore, type BottomPanelTab } from "@/stores/workspace-store"

export function ResultsPanel() {
  const { activeBottomTab, setActiveBottomTab, setShowResultsPanel } = useWorkspaceStore()
  const { activeResult, activeExplainPlan, outputLogs, messages, clearOutput } = useEditorStore()
  const { connections, toggleConnectionStatus } = useConnectionStore()

  const tabs: { id: BottomPanelTab; label: string; badge?: string | number; icon: React.ReactNode }[] = [
    {
      id: "results",
      label: "Results",
      badge: activeResult ? activeResult.rowCount : undefined,
      icon: <Table2 className="size-3.5" />,
    },
    {
      id: "output",
      label: "Output",
      badge: outputLogs.length > 0 ? outputLogs.length : undefined,
      icon: <TerminalSquare className="size-3.5" />,
    },
    {
      id: "services",
      label: "Services",
      icon: <PlugZap className="size-3.5" />,
    },
    {
      id: "plan",
      label: "Query Plan",
      icon: <Workflow className="size-3.5" />,
    },
    {
      id: "messages",
      label: "Messages",
      badge: messages.length > 0 ? messages.length : undefined,
      icon: <Info className="size-3.5" />,
    },
  ]

  return (
    <div className="flex h-full flex-col bg-ide-surface">
      {/* Bottom Panel Tab Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between border-b border-ide-border bg-ide-panel px-2">
        <div className="flex h-full items-center gap-0.5">
          {tabs.map((tab) => {
            const active = activeBottomTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveBottomTab(tab.id)}
                className={cn(
                  "relative flex h-full items-center gap-1.5 px-2.5 text-xs transition-colors",
                  active
                    ? "bg-ide-surface font-medium text-foreground"
                    : "text-muted-foreground hover:bg-ide-hover hover:text-foreground"
                )}
              >
                {active && <span className="absolute inset-x-0 top-0 h-[2px] bg-ide-accent" />}
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span className="rounded-[2px] bg-muted px-1 font-mono text-[10px] text-muted-foreground">
                    {tab.badge}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-1">
          {activeBottomTab === "output" && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={clearOutput}
              className="size-5 rounded-[3px] text-muted-foreground hover:text-foreground"
              title="Clear Output"
            >
              <Trash2 className="size-3" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => setShowResultsPanel(false)}
            className="size-5 rounded-[3px] text-muted-foreground hover:text-foreground"
            title="Hide Panel"
          >
            <X className="size-3" />
          </Button>
        </div>
      </div>

      {/* Tab Content */}
      <div className="min-h-0 flex-1">
        {activeBottomTab === "results" && (
          <DataGrid key={activeResult?.id ?? "empty"} result={activeResult} />
        )}

        {activeBottomTab === "output" && (
          <ScrollArea className="h-full p-2 font-mono text-[11px]">
            {outputLogs.length === 0 ? (
              <div className="py-6 text-center text-muted-foreground">No output logs yet.</div>
            ) : (
              <div className="space-y-1.5">
                {outputLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start gap-2 rounded-[3px] border border-ide-border/50 bg-ide-panel/40 px-2 py-1.5"
                  >
                    {log.status === "error" ? (
                      <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-ide-red" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-ide-green" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                        <span>
                          [{log.timestamp}] {log.connectionName}
                        </span>
                        <span>{log.durationMs} ms</span>
                      </div>
                      <div className="truncate text-foreground/90">{log.sql}</div>
                      <div
                        className={cn(
                          "mt-0.5",
                          log.status === "error" ? "text-ide-red" : "text-ide-green"
                        )}
                      >
                        {log.summary}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        )}

        {activeBottomTab === "services" && (
          <ScrollArea className="h-full p-2 text-xs">
            <div className="space-y-1">
              {connections.map((conn) => (
                <div
                  key={conn.id}
                  className="flex items-center justify-between rounded-[3px] border border-ide-border bg-ide-panel/50 px-3 py-1.5"
                >
                  <div className="flex items-center gap-2">
                    <EngineIcon engine={conn.engine} />
                    <div>
                      <div className="font-medium text-foreground">{conn.name}</div>
                      <div className="font-mono text-[10px] text-muted-foreground">
                        {conn.host}:{conn.port} / {conn.database} ({conn.version})
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "rounded-[2px] px-1.5 py-0.5 font-mono text-[10px]",
                        conn.status === "connected"
                          ? "bg-ide-green/15 text-ide-green"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {conn.status}
                    </span>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => toggleConnectionStatus(conn.id)}
                      className="h-6 gap-1 rounded-[3px]"
                    >
                      {conn.status === "connected" ? (
                        <>
                          <Plug className="size-3" /> Disconnect
                        </>
                      ) : (
                        <>
                          <PlugZap className="size-3" /> Connect
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        )}

        {activeBottomTab === "plan" && <ExplainPlanView plan={activeExplainPlan} />}

        {activeBottomTab === "messages" && (
          <ScrollArea className="h-full p-2 font-mono text-[11px]">
            <div className="space-y-1">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className="flex items-start gap-2 rounded-[3px] px-2 py-1 hover:bg-ide-hover/50"
                >
                  <span className="shrink-0 text-muted-foreground">[{msg.timestamp}]</span>
                  <span
                    className={cn(
                      "shrink-0 uppercase",
                      msg.level === "error"
                        ? "text-ide-red"
                        : msg.level === "warning"
                          ? "text-ide-amber"
                          : "text-ide-accent"
                    )}
                  >
                    {msg.level}
                  </span>
                  <span className="shrink-0 text-muted-foreground">({msg.source})</span>
                  <span className="text-foreground">{msg.message}</span>
                </div>
              ))}
            </div>
          </ScrollArea>
        )}
      </div>
    </div>
  )
}
