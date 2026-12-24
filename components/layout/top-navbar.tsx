"use client"

import * as React from "react"
import {
  Check,
  ChevronDown,
  Command,
  GitCommitHorizontal,
  Palette,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Square,
  User,
} from "lucide-react"
import { toast } from "sonner"
import { THEME_LIST, type AppTheme } from "@/constants/themes"
import { usePreferencesStore } from "@/stores/preferences-store"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { EngineIcon } from "@/components/shared/db-icon"
import { useConnectionStore } from "@/stores/connection-store"
import { useEditorStore } from "@/stores/editor-store"
import { useWorkspaceStore } from "@/stores/workspace-store"

const MENU_ITEMS = [
  "File",
  "Edit",
  "View",
  "Navigate",
  "Code",
  "Refactor",
  "Run",
  "Tools",
  "Window",
  "Help",
] as const

export function TopNavbar() {
  const { theme, setTheme } = usePreferencesStore()
  const mounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  )

  const {
    connections,
    activeConnectionId,
    activeDatabase,
    activeSchema,
    setActiveConnection,
    setActiveSchema,
  } = useConnectionStore()

  const {
    isExecuting,
    transactionMode,
    activeTransactionId,
    runQuery,
    stopExecution,
    openNewConsole,
    saveActiveTab,
    formatActiveTab,
    setTransactionMode,
    commitTransaction,
    rollbackTransaction,
  } = useEditorStore()

  const {
    toggleExplorer,
    toggleResultsPanel,
    setCommandPaletteOpen,
    setSearchEverywhereOpen,
    setSettingsDialogOpen,
    openConnectionDialog,
    toggleRightToolWindow,
  } = useWorkspaceStore()

  const activeConnection = connections.find((c) => c.id === activeConnectionId) ?? connections[0]
  const currentDbMeta =
    activeConnection?.databases.find((d) => d.name === activeDatabase) ??
    activeConnection?.databases[0]
  const availableSchemas = currentDbMeta?.schemas ?? []

  const handleMenuAction = (menu: string, action: string) => {
    switch (action) {
      case "new_console":
        openNewConsole()
        break
      case "new_connection":
        openConnectionDialog(null)
        break
      case "save":
        saveActiveTab()
        toast.success("SQL console saved")
        break
      case "format":
        formatActiveTab()
        toast.success("SQL formatted")
        break
      case "run":
        runQuery()
        break
      case "explain":
        runQuery(undefined, "explain")
        break
      case "toggle_explorer":
        toggleExplorer()
        break
      case "toggle_results":
        toggleResultsPanel()
        break
      case "search_everywhere":
        setSearchEverywhereOpen(true)
        break
      case "command_palette":
        setCommandPaletteOpen(true)
        break
      case "history":
        toggleRightToolWindow("history")
        break
      default:
        toast.info(`${menu} → ${action}`)
    }
  }

  return (
    <header className="flex h-9 w-full shrink-0 items-center justify-between border-b border-ide-border bg-ide-panel px-2 text-xs">
      {/* Left: Logo + Main Menus */}
      <div className="flex items-center gap-1.5">
        <div className="flex items-center gap-1.5 pr-1.5">
          <div className="flex size-5 items-center justify-center rounded-[3px] bg-gradient-to-br from-[#21D789] to-[#3574F0] text-[10px] font-bold text-white shadow-xs">
            DG
          </div>
          <span className="hidden font-semibold tracking-tight text-foreground sm:inline">
            DataGrip
          </span>
        </div>

        <nav className="hidden items-center lg:flex">
          {MENU_ITEMS.map((menu) => (
            <DropdownMenu key={menu}>
              <DropdownMenuTrigger className="rounded-[3px] px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-ide-hover hover:text-foreground">
                {menu}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52">
                {menu === "File" && (
                  <>
                    <DropdownMenuItem onClick={() => handleMenuAction(menu, "new_console")}>
                      New Query Console
                      <DropdownMenuShortcut>Ctrl+N</DropdownMenuShortcut>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleMenuAction(menu, "new_connection")}>
                      New Data Source...
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => handleMenuAction(menu, "save")}>
                      Save Console
                      <DropdownMenuShortcut>Ctrl+S</DropdownMenuShortcut>
                    </DropdownMenuItem>
                  </>
                )}
                {menu === "Edit" && (
                  <>
                    <DropdownMenuItem onClick={() => handleMenuAction(menu, "format")}>
                      Format SQL
                      <DropdownMenuShortcut>Ctrl+Alt+L</DropdownMenuShortcut>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleMenuAction(menu, "command_palette")}>
                      Command Palette
                      <DropdownMenuShortcut>Ctrl+Shift+P</DropdownMenuShortcut>
                    </DropdownMenuItem>
                  </>
                )}
                {menu === "View" && (
                  <>
                    <DropdownMenuItem onClick={() => handleMenuAction(menu, "toggle_explorer")}>
                      Toggle Database Explorer
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleMenuAction(menu, "toggle_results")}>
                      Toggle Services / Results
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleMenuAction(menu, "history")}>
                      Query History
                    </DropdownMenuItem>
                  </>
                )}
                {menu === "Run" && (
                  <>
                    <DropdownMenuItem onClick={() => handleMenuAction(menu, "run")}>
                      Execute Query
                      <DropdownMenuShortcut>Ctrl+Enter</DropdownMenuShortcut>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleMenuAction(menu, "explain")}>
                      Explain Plan
                    </DropdownMenuItem>
                  </>
                )}
                {menu !== "File" && menu !== "Edit" && menu !== "View" && menu !== "Run" && (
                  <>
                    <DropdownMenuItem onClick={() => handleMenuAction(menu, "search_everywhere")}>
                      Search Everywhere
                      <DropdownMenuShortcut>Ctrl+Shift+A</DropdownMenuShortcut>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleMenuAction(menu, "command_palette")}>
                      Find Action...
                      <DropdownMenuShortcut>Ctrl+Shift+P</DropdownMenuShortcut>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ))}
        </nav>
      </div>

      {/* Center: Connection, Schema, Run/Stop, Transaction Controls */}
      <div className="flex items-center gap-1.5">
        {/* Connection Selector */}
        <Select
          value={activeConnectionId}
          onValueChange={(val) => {
            if (val) setActiveConnection(val)
          }}
        >
          <SelectTrigger className="h-6 min-w-[165px] gap-1.5 rounded-[3px] border-ide-border bg-ide-surface px-2 text-xs">
            <div className="flex items-center gap-1.5 truncate">
              {activeConnection && (
                <>
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: activeConnection.color }}
                  />
                  <EngineIcon engine={activeConnection.engine} />
                </>
              )}
              <SelectValue placeholder="Connection" />
            </div>
          </SelectTrigger>
          <SelectContent>
            {connections.map((conn) => (
              <SelectItem key={conn.id} value={conn.id}>
                <div className="flex items-center gap-2">
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: conn.color }}
                  />
                  <span>{conn.name}</span>
                  <span className="text-[10px] text-muted-foreground">({conn.database})</span>
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Schema Selector */}
        <Select
          value={activeSchema}
          onValueChange={(val) => {
            if (val) setActiveSchema(val)
          }}
        >
          <SelectTrigger className="h-6 min-w-[100px] rounded-[3px] border-ide-border bg-ide-surface px-2 font-mono text-xs">
            <SelectValue placeholder="Schema" />
          </SelectTrigger>
          <SelectContent>
            {availableSchemas.map((s) => (
              <SelectItem key={s.id} value={s.name}>
                <span className="font-mono">{s.name}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="mx-0.5 h-4 w-px bg-ide-border" />

        {/* Run / Stop */}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => runQuery()}
                className="h-6 w-7 rounded-[3px] text-ide-green hover:bg-ide-hover hover:text-ide-green"
              />
            }
          >
            <Play className="size-3.5 fill-current" />
          </TooltipTrigger>
          <TooltipContent>Execute Query (Ctrl+Enter)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={!isExecuting}
                onClick={stopExecution}
                aria-label="Stop Execution"
                className="h-6 w-7 rounded-[3px] text-ide-red hover:bg-ide-hover hover:text-ide-red disabled:opacity-35"
              />
            }
          >
            <Square className="size-3 fill-current" />
          </TooltipTrigger>
          <TooltipContent>Stop Execution</TooltipContent>
        </Tooltip>

        <div className="mx-0.5 hidden h-4 w-px bg-ide-border sm:block" />

        {/* Transaction Controls */}
        <div className="hidden items-center gap-0.5 sm:flex">
          <DropdownMenu>
            <DropdownMenuTrigger className="flex h-6 items-center gap-1 rounded-[3px] border border-ide-border bg-ide-surface px-1.5 text-[11px] text-muted-foreground hover:bg-ide-hover hover:text-foreground">
              <span>Tx: {transactionMode === "auto" ? "Auto" : "Manual"}</span>
              <ChevronDown className="size-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => void setTransactionMode("auto")}>
                <Check className={`mr-1.5 size-3 ${transactionMode === "auto" ? "opacity-100" : "opacity-0"}`} />
                Auto Commit
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void setTransactionMode("manual")}>
                <Check className={`mr-1.5 size-3 ${transactionMode === "manual" ? "opacity-100" : "opacity-0"}`} />
                Manual Commit
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={!activeTransactionId}
                  aria-label="Commit Transaction"
                  onClick={async () => {
                    const ok = await commitTransaction()
                    if (ok) toast.success("Transaction committed")
                    else toast.error("Commit failed")
                  }}
                  className="h-6 w-6 rounded-[3px]"
                />
              }
            >
              <GitCommitHorizontal className="size-3.5 text-ide-green" />
            </TooltipTrigger>
            <TooltipContent>Commit Transaction</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={!activeTransactionId}
                  aria-label="Rollback Transaction"
                  onClick={async () => {
                    const ok = await rollbackTransaction()
                    if (ok) toast.info("Transaction rolled back")
                    else toast.error("Rollback failed")
                  }}
                  className="h-6 w-6 rounded-[3px]"
                />
              }
            >
              <RotateCcw className="size-3.5 text-ide-amber" />
            </TooltipTrigger>
            <TooltipContent>Rollback Transaction</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Right: Search Everywhere, Command Palette, Theme, Settings, Profile */}
      <div className="flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                onClick={() => openConnectionDialog(null)}
                className="hidden h-6 gap-1 rounded-[3px] px-2 text-xs text-muted-foreground hover:bg-ide-hover hover:text-foreground md:inline-flex"
              />
            }
          >
            <Plus className="size-3.5" />
            <span>New Source</span>
          </TooltipTrigger>
          <TooltipContent>Add Database Connection</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setSearchEverywhereOpen(true)}
                className="h-6 w-6 rounded-[3px] text-muted-foreground hover:bg-ide-hover hover:text-foreground"
              />
            }
          >
            <Search className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>Search Everywhere (Ctrl+Shift+A)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setCommandPaletteOpen(true)}
                className="h-6 w-6 rounded-[3px] text-muted-foreground hover:bg-ide-hover hover:text-foreground"
              />
            }
          >
            <Command className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>Command Palette (Ctrl+Shift+P)</TooltipContent>
        </Tooltip>

        {/* Theme Selector (10 Themes) */}
        <DropdownMenu>
          <DropdownMenuTrigger
            className="flex h-6 w-6 items-center justify-center rounded-[3px] text-muted-foreground hover:bg-ide-hover hover:text-foreground"
            title="Select Theme"
          >
            <Palette className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {THEME_LIST.map((t) => (
              <DropdownMenuItem
                key={t.id}
                onClick={() => setTheme(t.id as AppTheme)}
              >
                <span
                  className="mr-2 size-2.5 rounded-full border border-white/20"
                  style={{ backgroundColor: t.cssVars.background }}
                />
                <span>{t.label}</span>
                {mounted && theme === t.id && <Check className="ml-auto size-3" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setSettingsDialogOpen(true)}
                className="h-6 w-6 rounded-[3px] text-muted-foreground hover:bg-ide-hover hover:text-foreground"
              />
            }
          >
            <Settings className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>Settings / Preferences</TooltipContent>
        </Tooltip>

        <DropdownMenu>
          <DropdownMenuTrigger className="ml-0.5 flex size-6 items-center justify-center rounded-full bg-ide-accent/20 text-ide-accent hover:bg-ide-accent/30">
            <User className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <div className="px-2 py-1.5 text-xs">
              <div className="font-medium">postgres_admin</div>
              <div className="text-[11px] text-muted-foreground">Workspace: attendancekeeper</div>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => openConnectionDialog(activeConnectionId)}>
              Manage Connections
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
