"use client"

import * as React from "react"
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
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useConnectionStore } from "@/stores/connection-store"
import { useEditorStore } from "@/stores/editor-store"
import { useExplorerStore } from "@/stores/explorer-store"
import { useWorkspaceStore } from "@/stores/workspace-store"

export function RightToolPanel() {
  const { rightToolWindow, toggleRightToolWindow, openDdlDialog } = useWorkspaceStore()
  const { selectedNode } = useExplorerStore()
  const { connections, activeConnectionId, activeDatabase } = useConnectionStore()
  const { history, tabs, runQuery, openNewConsole, setActiveTab } = useEditorStore()

  const activeConn = connections.find((c) => c.id === activeConnectionId)

  const [historySearch, setHistorySearch] = React.useState("")
  const [terminalInput, setTerminalInput] = React.useState("")
  const [terminalLines, setTerminalLines] = React.useState<string[]>([])

  const editorTodos = React.useMemo(() => {
    const items: { tabId: string; tabTitle: string; line: number; text: string }[] = []
    for (const tab of tabs) {
      const lines = tab.content.split("\n")
      lines.forEach((line, idx) => {
        const match = line.match(/--\s*(TODO|FIXME)\s*:?\s*(.+)$/i)
        if (match) {
          items.push({
            tabId: tab.id,
            tabTitle: tab.title,
            line: idx + 1,
            text: `${match[1].toUpperCase()}: ${match[2].trim()}`,
          })
        }
      })
    }
    return items
  }, [tabs])

  if (!rightToolWindow) return null

  const titleMap = {
    structure: { label: "Structure", icon: <Wrench className="size-3.5" /> },
    history: { label: "Query History", icon: <History className="size-3.5" /> },
    files: { label: "Files & Consoles", icon: <FileCode2 className="size-3.5" /> },
    todo: { label: "TODO", icon: <ListTodo className="size-3.5" /> },
    terminal: { label: "SQL Terminal", icon: <Terminal className="size-3.5" /> },
  }[rightToolWindow]

  // Find selected table metadata for Structure panel
  const selectedConn = connections.find((c) => c.id === selectedNode?.connectionId)
  const selectedTable = selectedConn?.databases
    .flatMap((d) => d.schemas)
    .find((s) => s.name === selectedNode?.schema)
    ?.tables.find((t) => t.name === selectedNode?.objectName)

  const filteredHistory = historySearch.trim()
    ? history.filter(
        (h) =>
          h.sql.toLowerCase().includes(historySearch.toLowerCase()) ||
          h.connectionName.toLowerCase().includes(historySearch.toLowerCase())
      )
    : history

  return (
    <div className="flex h-full flex-col bg-ide-panel text-xs">
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-ide-border px-2.5">
        <div className="flex items-center gap-1.5 font-medium text-foreground">
          {titleMap.icon}
          <span>{titleMap.label}</span>
        </div>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => toggleRightToolWindow(rightToolWindow)}
          className="size-5 rounded-[3px] text-muted-foreground hover:text-foreground"
        >
          <X className="size-3" />
        </Button>
      </div>

      {/* STRUCTURE */}
      {rightToolWindow === "structure" && (
        <ScrollArea className="flex-1 p-2">
          {!selectedTable ? (
            <div className="py-8 text-center text-muted-foreground">
              Select a table in the Database Explorer to inspect its columns, indexes, and constraints.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-ide-border pb-1.5">
                <div>
                  <div className="font-mono font-semibold text-foreground">
                    {selectedNode?.schema}.{selectedTable.name}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {selectedTable.columns.length} columns · {selectedTable.indexes.length} indexes
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    openDdlDialog(`${selectedNode?.schema}.${selectedTable.name} DDL`, selectedTable.ddl)
                  }
                  className="h-6 rounded-[3px]"
                >
                  View DDL
                </Button>
              </div>

              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Columns
                </div>
                <div className="space-y-0.5 font-mono text-[11px]">
                  {selectedTable.columns.map((col) => (
                    <div
                      key={col.name}
                      className="flex items-center justify-between rounded-[2px] px-1.5 py-0.5 hover:bg-ide-hover"
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        {col.isPrimaryKey && <KeyRound className="size-3 shrink-0 text-[#E0A84C]" />}
                        {col.isForeignKey && !col.isPrimaryKey && (
                          <Link2 className="size-3 shrink-0 text-[#4E8AE0]" />
                        )}
                        <span className="truncate">{col.name}</span>
                      </div>
                      <span className="ml-2 shrink-0 text-[10px] text-muted-foreground">
                        {col.dataType}
                        {col.nullable ? "" : " NOT NULL"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {selectedTable.indexes.length > 0 && (
                <div>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Indexes
                  </div>
                  <div className="space-y-1 font-mono text-[11px]">
                    {selectedTable.indexes.map((idx) => (
                      <div
                        key={idx.name}
                        className="rounded-[2px] border border-ide-border/60 bg-ide-surface px-2 py-1"
                      >
                        <div className="font-medium text-foreground">{idx.name}</div>
                        <div className="text-[10px] text-muted-foreground">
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
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Foreign Keys
                  </div>
                  <div className="space-y-1 font-mono text-[11px]">
                    {selectedTable.foreignKeys.map((fk) => (
                      <div
                        key={fk.name}
                        className="rounded-[2px] border border-ide-border/60 bg-ide-surface px-2 py-1"
                      >
                        <div className="font-medium text-foreground">{fk.name}</div>
                        <div className="text-[10px] text-muted-foreground">
                          ({fk.columns.join(", ")}) → {fk.referencedTable}({fk.referencedColumns.join(", ")})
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
          <div className="flex items-center gap-1 border-b border-ide-border bg-ide-surface px-2 py-1">
            <Search className="size-3 text-muted-foreground" />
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
                  className="group rounded-[3px] border border-ide-border bg-ide-surface p-2 hover:border-ide-accent/60"
                >
                  <div className="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>
                      {item.connectionName} · {item.executedAt}
                    </span>
                    <span className={item.status === "error" ? "text-ide-red" : "text-ide-green"}>
                      {item.durationMs} ms · {item.rowCount} rows
                    </span>
                  </div>
                  <pre className="line-clamp-3 whitespace-pre-wrap font-mono text-[11px] text-foreground">
                    {item.sql}
                  </pre>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => runQuery(item.sql)}
                      className="h-5 gap-1 rounded-[2px] px-1.5 text-[10px]"
                    >
                      <Play className="size-2.5 text-ide-green" />
                      Re-run
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => openNewConsole(item.connectionId, undefined, item.schema, item.sql)}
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
                className="flex w-full items-center justify-between rounded-[3px] px-2 py-1.5 text-left hover:bg-ide-hover"
              >
                <span className="flex items-center gap-1.5 font-mono text-[11px]">
                  <FileCode2 className="size-3.5 text-ide-green" />
                  {tab.title}
                </span>
                <span className="text-[10px] text-muted-foreground">{tab.schema}</span>
              </button>
            ))}
          </div>
        </ScrollArea>
      )}

      {/* TODO */}
      {rightToolWindow === "todo" && (
        <ScrollArea className="flex-1 p-2">
          {editorTodos.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">
              No <code className="font-mono">-- TODO:</code> comments found in open SQL consoles.
            </div>
          ) : (
            <div className="space-y-1.5 text-[11px]">
              {editorTodos.map((item, idx) => (
                <button
                  key={`${item.tabId}-${item.line}-${idx}`}
                  type="button"
                  onClick={() => setActiveTab(item.tabId)}
                  className="w-full rounded-[3px] border border-ide-border bg-ide-surface p-2 text-left hover:border-ide-accent/60"
                >
                  <div className="font-mono text-ide-amber">{item.text}</div>
                  <div className="mt-0.5 text-[10px] text-muted-foreground">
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
        <div className="flex min-h-0 flex-1 flex-col bg-ide-surface font-mono text-[11px]">
          <div className="border-b border-ide-border bg-ide-panel/60 px-2 py-1 text-[10px] text-muted-foreground">
            {activeConn && activeConn.status === "connected"
              ? `Connected: ${activeConn.name} (${activeDatabase || activeConn.database})`
              : "Not connected — connect a data source to execute SQL"}
          </div>
          <ScrollArea className="flex-1 p-2">
            <div className="space-y-1">
              {terminalLines.length === 0 ? (
                <div className="text-muted-foreground">
                  Type <span className="text-foreground">help</span>, <span className="text-foreground">clear</span>, or any SQL statement.
                </div>
              ) : (
                terminalLines.map((line, i) => (
                  <div key={i} className="whitespace-pre-wrap text-foreground/90">
                    {line}
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const cmd = terminalInput.trim()
              if (!cmd) return
              if (cmd.toLowerCase() === "clear") {
                setTerminalLines([])
              } else if (cmd.toLowerCase() === "help") {
                setTerminalLines((prev) => [
                  ...prev,
                  `sql> ${cmd}`,
                  "Commands: help, clear, or any SQL statement (executed on active connection).",
                ])
              } else {
                void runQuery(cmd)
                setTerminalLines((prev) => [...prev, `sql> ${cmd}`])
              }
              setTerminalInput("")
            }}
            className="flex items-center border-t border-ide-border px-2 py-1"
          >
            <span className="mr-1.5 text-ide-green">sql&gt;</span>
            <input
              value={terminalInput}
              onChange={(e) => setTerminalInput(e.target.value)}
              placeholder="Enter SQL statement..."
              className="w-full bg-transparent text-foreground outline-none"
            />
          </form>
        </div>
      )}
    </div>
  )
}
