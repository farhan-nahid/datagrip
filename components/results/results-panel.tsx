"use client";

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
} from "lucide-react";
import type * as React from "react";
import { DataGrid } from "@/components/results/data-grid";
import { ExplainPlanView } from "@/components/results/explain-plan-view";
import { EngineIcon } from "@/components/shared/db-icon";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { useConnectionStore } from "@/stores/connection-store";
import { useEditorStore } from "@/stores/editor-store";
import { type BottomPanelTab, useWorkspaceStore } from "@/stores/workspace-store";

export function ResultsPanel() {
  const { activeBottomTab, setActiveBottomTab, setShowResultsPanel } =
    useWorkspaceStore();
  const { activeResult, activeExplainPlan, outputLogs, messages, clearOutput } =
    useEditorStore();
  const { connections, toggleConnectionStatus } = useConnectionStore();

  const tabs: {
    id: BottomPanelTab;
    label: string;
    badge?: string | number;
    icon: React.ReactNode;
  }[] = [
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
  ];

  return (
    <div className="bg-ide-surface flex h-full flex-col">
      {/* Bottom Panel Tab Bar */}
      <div className="border-ide-border bg-ide-panel flex h-7 shrink-0 items-center justify-between border-b px-2">
        <div className="flex h-full items-center gap-0.5">
          {tabs.map((tab) => {
            const active = activeBottomTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveBottomTab(tab.id)}
                className={cn(
                  "relative flex h-full items-center gap-1.5 px-2.5 text-xs transition-colors",
                  active
                    ? "bg-ide-surface text-foreground font-medium"
                    : "text-muted-foreground hover:bg-ide-hover hover:text-foreground",
                )}
              >
                {active && (
                  <span className="bg-ide-accent absolute inset-x-0 top-0 h-[2px]" />
                )}
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span className="bg-muted text-muted-foreground rounded-[2px] px-1 font-mono text-[10px]">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          {activeBottomTab === "output" && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={clearOutput}
              className="text-muted-foreground hover:text-foreground size-5 rounded-[3px]"
              title="Clear Output"
            >
              <Trash2 className="size-3" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => setShowResultsPanel(false)}
            className="text-muted-foreground hover:text-foreground size-5 rounded-[3px]"
            title="Hide Panel"
          >
            <X className="size-3" />
          </Button>
        </div>
      </div>

      {/* Tab Content */}
      <div className="min-h-0 flex-1">
        {activeBottomTab === "results" && (
          <DataGrid
            key={`${activeResult?.id ?? "empty"}-${activeResult?.offset ?? 0}`}
            result={activeResult}
          />
        )}

        {activeBottomTab === "output" && (
          <ScrollArea className="h-full p-2 font-mono text-[11px]">
            {outputLogs.length === 0 ? (
              <div className="text-muted-foreground py-6 text-center">
                No output logs yet.
              </div>
            ) : (
              <div className="space-y-1.5">
                {outputLogs.map((log) => (
                  <div
                    key={log.id}
                    className="border-ide-border/50 bg-ide-panel/40 flex items-start gap-2 rounded-[3px] border px-2 py-1.5"
                  >
                    {log.status === "error" ? (
                      <AlertCircle className="text-ide-red mt-0.5 size-3.5 shrink-0" />
                    ) : (
                      <CheckCircle2 className="text-ide-green mt-0.5 size-3.5 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-muted-foreground flex items-center justify-between text-[10px]">
                        <span>
                          [{log.timestamp}] {log.connectionName}
                        </span>
                        <span>{log.durationMs} ms</span>
                      </div>
                      <div className="text-foreground/90 truncate">{log.sql}</div>
                      <div
                        className={cn(
                          "mt-0.5",
                          log.status === "error" ? "text-ide-red" : "text-ide-green",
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
                  className="border-ide-border bg-ide-panel/50 flex items-center justify-between rounded-[3px] border px-3 py-1.5"
                >
                  <div className="flex items-center gap-2">
                    <EngineIcon engine={conn.engine} />
                    <div>
                      <div className="text-foreground font-medium">{conn.name}</div>
                      <div className="text-muted-foreground font-mono text-[10px]">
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
                          : "bg-muted text-muted-foreground",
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
                  className="hover:bg-ide-hover/50 flex items-start gap-2 rounded-[3px] px-2 py-1"
                >
                  <span className="text-muted-foreground shrink-0">
                    [{msg.timestamp}]
                  </span>
                  <span
                    className={cn(
                      "shrink-0 uppercase",
                      msg.level === "error"
                        ? "text-ide-red"
                        : msg.level === "warning"
                          ? "text-ide-amber"
                          : "text-ide-accent",
                    )}
                  >
                    {msg.level}
                  </span>
                  <span className="text-muted-foreground shrink-0">({msg.source})</span>
                  <span className="text-foreground">{msg.message}</span>
                </div>
              ))}
            </div>
          </ScrollArea>
        )}
      </div>
    </div>
  );
}
