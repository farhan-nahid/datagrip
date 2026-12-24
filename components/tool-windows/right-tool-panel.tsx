"use client";

import {
  FileCode2,
  History,
  KeyRound,
  Link2,
  ListTodo,
  Play,
  Search,
  Terminal,
  Wrench,
  X,
} from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useConnectionStore } from "@/stores/connection-store";
import { useEditorStore } from "@/stores/editor-store";
import { useExplorerStore } from "@/stores/explorer-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

export function RightToolPanel() {
  const { rightToolWindow, toggleRightToolWindow, openDdlDialog } = useWorkspaceStore();
  const { selectedNode } = useExplorerStore();
  const { connections, activeConnectionId, activeDatabase } = useConnectionStore();
  const { history, tabs, runQuery, openNewConsole, setActiveTab } = useEditorStore();

  const activeConn = connections.find((c) => c.id === activeConnectionId);

  const [historySearch, setHistorySearch] = React.useState("");
  const [terminalInput, setTerminalInput] = React.useState("");
  const [terminalLines, setTerminalLines] = React.useState<
    { id: string; text: string }[]
  >([]);

  const editorTodos = React.useMemo(() => {
    const items: { tabId: string; tabTitle: string; line: number; text: string }[] = [];
    for (const tab of tabs) {
      const lines = tab.content.split("\n");
      lines.forEach((line, idx) => {
        const match = line.match(/--\s*(TODO|FIXME)\s*:?\s*(.+)$/i);
        if (match) {
          items.push({
            tabId: tab.id,
            tabTitle: tab.title,
            line: idx + 1,
            text: `${match[1].toUpperCase()}: ${match[2].trim()}`,
          });
        }
      });
    }
    return items;
  }, [tabs]);

  if (!rightToolWindow) return null;

  const titleMap = {
    structure: { label: "Structure", icon: <Wrench className="size-3.5" /> },
    history: { label: "Query History", icon: <History className="size-3.5" /> },
    files: { label: "Files & Consoles", icon: <FileCode2 className="size-3.5" /> },
    todo: { label: "TODO", icon: <ListTodo className="size-3.5" /> },
    terminal: { label: "SQL Terminal", icon: <Terminal className="size-3.5" /> },
  }[rightToolWindow];

  // Find selected table metadata for Structure panel
  const selectedConn = connections.find((c) => c.id === selectedNode?.connectionId);
  const selectedTable = selectedConn?.databases
    .flatMap((d) => d.schemas)
    .find((s) => s.name === selectedNode?.schema)
    ?.tables.find((t) => t.name === selectedNode?.objectName);

  const filteredHistory = historySearch.trim()
    ? history.filter(
        (h) =>
          h.sql.toLowerCase().includes(historySearch.toLowerCase()) ||
          h.connectionName.toLowerCase().includes(historySearch.toLowerCase()),
      )
    : history;

  return (
    <div className="bg-ide-panel flex h-full flex-col text-xs">
      <div className="border-ide-border flex h-8 shrink-0 items-center justify-between border-b px-2.5">
        <div className="text-foreground flex items-center gap-1.5 font-medium">
          {titleMap.icon}
          <span>{titleMap.label}</span>
        </div>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => toggleRightToolWindow(rightToolWindow)}
          className="text-muted-foreground hover:text-foreground size-5 rounded-[3px]"
        >
          <X className="size-3" />
        </Button>
      </div>

      {/* STRUCTURE */}
      {rightToolWindow === "structure" && (
        <ScrollArea className="flex-1 p-2">
          {!selectedTable ? (
            <div className="text-muted-foreground py-8 text-center">
              Select a table in the Database Explorer to inspect its columns, indexes, and
              constraints.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="border-ide-border flex items-center justify-between border-b pb-1.5">
                <div>
                  <div className="text-foreground font-mono font-semibold">
                    {selectedNode?.schema}.{selectedTable.name}
                  </div>
                  <div className="text-muted-foreground text-[11px]">
                    {selectedTable.columns.length} columns ·{" "}
                    {selectedTable.indexes.length} indexes
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    openDdlDialog(
                      `${selectedNode?.schema}.${selectedTable.name} DDL`,
                      selectedTable.ddl,
                    )
                  }
                  className="h-6 rounded-[3px]"
                >
                  View DDL
                </Button>
              </div>

              <div>
                <div className="text-muted-foreground mb-1 text-[10px] font-semibold tracking-wider uppercase">
                  Columns
                </div>
                <div className="space-y-0.5 font-mono text-[11px]">
                  {selectedTable.columns.map((col) => (
                    <div
                      key={col.name}
                      className="hover:bg-ide-hover flex items-center justify-between rounded-[2px] px-1.5 py-0.5"
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        {col.isPrimaryKey && (
                          <KeyRound className="size-3 shrink-0 text-[#E0A84C]" />
                        )}
                        {col.isForeignKey && !col.isPrimaryKey && (
                          <Link2 className="size-3 shrink-0 text-[#4E8AE0]" />
                        )}
                        <span className="truncate">{col.name}</span>
                      </div>
                      <span className="text-muted-foreground ml-2 shrink-0 text-[10px]">
                        {col.dataType}
                        {col.nullable ? "" : " NOT NULL"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {selectedTable.indexes.length > 0 && (
                <div>
                  <div className="text-muted-foreground mb-1 text-[10px] font-semibold tracking-wider uppercase">
                    Indexes
                  </div>
                  <div className="space-y-1 font-mono text-[11px]">
                    {selectedTable.indexes.map((idx) => (
                      <div
                        key={idx.name}
                        className="border-ide-border/60 bg-ide-surface rounded-[2px] border px-2 py-1"
                      >
                        <div className="text-foreground font-medium">{idx.name}</div>
                        <div className="text-muted-foreground text-[10px]">
                          {idx.method.toUpperCase()} ({idx.columns.join(", ")})
                          {idx.isUnique ? " · UNIQUE" : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedTable.foreignKeys.length > 0 && (
                <div>
                  <div className="text-muted-foreground mb-1 text-[10px] font-semibold tracking-wider uppercase">
                    Foreign Keys
                  </div>
                  <div className="space-y-1 font-mono text-[11px]">
                    {selectedTable.foreignKeys.map((fk) => (
                      <div
                        key={fk.name}
                        className="border-ide-border/60 bg-ide-surface rounded-[2px] border px-2 py-1"
                      >
                        <div className="text-foreground font-medium">{fk.name}</div>
                        <div className="text-muted-foreground text-[10px]">
                          ({fk.columns.join(", ")}) → {fk.referencedTable}(
                          {fk.referencedColumns.join(", ")})
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </ScrollArea>
      )}

      {/* QUERY HISTORY */}
      {rightToolWindow === "history" && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-ide-border bg-ide-surface flex items-center gap-1 border-b px-2 py-1">
            <Search className="text-muted-foreground size-3" />
            <Input
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search query history..."
              className="h-5 border-0 bg-transparent px-1 text-xs shadow-none focus-visible:ring-0"
            />
          </div>
          <ScrollArea className="flex-1 p-2">
            <div className="space-y-1.5">
              {filteredHistory.map((item) => (
                <div
                  key={item.id}
                  className="group border-ide-border bg-ide-surface hover:border-ide-accent/60 rounded-[3px] border p-2"
                >
                  <div className="text-muted-foreground mb-1 flex items-center justify-between text-[10px]">
                    <span>
                      {item.connectionName} · {item.executedAt}
                    </span>
                    <span
                      className={
                        item.status === "error" ? "text-ide-red" : "text-ide-green"
                      }
                    >
                      {item.durationMs} ms · {item.rowCount} rows
                    </span>
                  </div>
                  <pre className="text-foreground line-clamp-3 font-mono text-[11px] whitespace-pre-wrap">
                    {item.sql}
                  </pre>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => runQuery(item.sql)}
                      className="h-5 gap-1 rounded-[2px] px-1.5 text-[10px]"
                    >
                      <Play className="text-ide-green size-2.5" />
                      Re-run
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        openNewConsole(
                          item.connectionId,
                          undefined,
                          item.schema,
                          item.sql,
                        )
                      }
                      className="h-5 rounded-[2px] px-1.5 text-[10px]"
                    >
                      Open in Console
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        </div>
      )}

      {/* FILES */}
      {rightToolWindow === "files" && (
        <ScrollArea className="flex-1 p-2">
          <div className="space-y-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="hover:bg-ide-hover flex w-full items-center justify-between rounded-[3px] px-2 py-1.5 text-left"
              >
                <span className="flex items-center gap-1.5 font-mono text-[11px]">
                  <FileCode2 className="text-ide-green size-3.5" />
                  {tab.title}
                </span>
                <span className="text-muted-foreground text-[10px]">{tab.schema}</span>
              </button>
            ))}
          </div>
        </ScrollArea>
      )}

      {/* TODO */}
      {rightToolWindow === "todo" && (
        <ScrollArea className="flex-1 p-2">
          {editorTodos.length === 0 ? (
            <div className="text-muted-foreground py-8 text-center">
              No <code className="font-mono">-- TODO:</code> comments found in open SQL
              consoles.
            </div>
          ) : (
            <div className="space-y-1.5 text-[11px]">
              {editorTodos.map((item) => (
                <button
                  key={`${item.tabId}-${item.line}-${item.text}`}
                  type="button"
                  onClick={() => setActiveTab(item.tabId)}
                  className="border-ide-border bg-ide-surface hover:border-ide-accent/60 w-full rounded-[3px] border p-2 text-left"
                >
                  <div className="text-ide-amber font-mono">{item.text}</div>
                  <div className="text-muted-foreground mt-0.5 text-[10px]">
                    {item.tabTitle} : line {item.line}
                  </div>
                </button>
              ))}
            </div>
          )}
        </ScrollArea>
      )}

      {/* TERMINAL */}
      {rightToolWindow === "terminal" && (
        <div className="bg-ide-surface flex min-h-0 flex-1 flex-col font-mono text-[11px]">
          <div className="border-ide-border bg-ide-panel/60 text-muted-foreground border-b px-2 py-1 text-[10px]">
            {activeConn && activeConn.status === "connected"
              ? `Connected: ${activeConn.name} (${activeDatabase || activeConn.database})`
              : "Not connected — connect a data source to execute SQL"}
          </div>
          <ScrollArea className="flex-1 p-2">
            <div className="space-y-1">
              {terminalLines.length === 0 ? (
                <div className="text-muted-foreground">
                  Type <span className="text-foreground">help</span>,{" "}
                  <span className="text-foreground">clear</span>, or any SQL statement.
                </div>
              ) : (
                terminalLines.map((line) => (
                  <div key={line.id} className="text-foreground/90 whitespace-pre-wrap">
                    {line.text}
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cmd = terminalInput.trim();
              if (!cmd) return;
              if (cmd.toLowerCase() === "clear") {
                setTerminalLines([]);
              } else if (cmd.toLowerCase() === "help") {
                const now = Date.now();
                setTerminalLines((prev) => [
                  ...prev,
                  { id: `t-${now}-1`, text: `sql> ${cmd}` },
                  {
                    id: `t-${now}-2`,
                    text: "Commands: help, clear, or any SQL statement (executed on active connection).",
                  },
                ]);
              } else {
                void runQuery(cmd);
                setTerminalLines((prev) => [
                  ...prev,
                  { id: `t-${Date.now()}`, text: `sql> ${cmd}` },
                ]);
              }
              setTerminalInput("");
            }}
            className="border-ide-border flex items-center border-t px-2 py-1"
          >
            <span className="text-ide-green mr-1.5">sql&gt;</span>
            <input
              value={terminalInput}
              onChange={(e) => setTerminalInput(e.target.value)}
              placeholder="Enter SQL statement..."
              className="text-foreground w-full bg-transparent outline-none"
            />
          </form>
        </div>
      )}
    </div>
  );
}
