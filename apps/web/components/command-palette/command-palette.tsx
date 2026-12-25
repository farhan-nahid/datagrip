"use client";

import { Command } from "cmdk";
import {
  AlignLeft,
  Columns3,
  Database,
  FilePlus2,
  History,
  Play,
  Plus,
  Search,
  Settings,
  SunMoon,
  Table2,
} from "lucide-react";
import type * as React from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useConnectionStore } from "@/stores/connection-store";
import { useEditorStore } from "@/stores/editor-store";
import { usePreferencesStore } from "@/stores/preferences-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

export function GlobalCommandPalette() {
  const { theme, setTheme } = usePreferencesStore();
  const {
    commandPaletteOpen,
    searchEverywhereOpen,
    setCommandPaletteOpen,
    setSearchEverywhereOpen,
    setSettingsDialogOpen,
    openConnectionDialog,
    toggleExplorer,
    toggleResultsPanel,
    toggleRightToolWindow,
  } = useWorkspaceStore();

  const { connections } = useConnectionStore();
  const { openNewConsole, openTableTab, runQuery, formatActiveTab } = useEditorStore();

  const isOpen = commandPaletteOpen || searchEverywhereOpen;
  const isSearchMode = searchEverywhereOpen && !commandPaletteOpen;

  const closeAll = () => {
    setCommandPaletteOpen(false);
    setSearchEverywhereOpen(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && closeAll()}>
      <DialogContent className="border-ide-border bg-ide-panel max-w-xl overflow-hidden p-0 shadow-2xl">
        <DialogTitle className="sr-only">
          {isSearchMode ? "Search Everywhere" : "Command Palette"}
        </DialogTitle>
        <Command className="bg-ide-panel text-foreground flex flex-col">
          <div className="border-ide-border flex items-center border-b px-3">
            <Search className="text-muted-foreground mr-2 size-4 shrink-0" />
            <Command.Input
              autoFocus
              placeholder={
                isSearchMode
                  ? "Search Everywhere: tables, columns, schemas, actions..."
                  : "Type a command or action..."
              }
              className="placeholder:text-muted-foreground flex h-10 w-full bg-transparent text-xs outline-none"
            />
          </div>

          <Command.List className="max-h-[340px] overflow-y-auto p-1.5 text-xs">
            <Command.Empty className="text-muted-foreground py-6 text-center">
              No matching commands or database objects.
            </Command.Empty>

            <Command.Group
              heading="Actions"
              className="text-muted-foreground px-1 py-1 text-[10px] font-medium"
            >
              <CommandItem
                onSelect={() => {
                  runQuery();
                  closeAll();
                }}
                icon={<Play className="text-ide-green size-3.5" />}
                label="Execute Current SQL Query"
                shortcut="Ctrl+Enter"
              />
              <CommandItem
                onSelect={() => {
                  formatActiveTab();
                  toast.success("SQL formatted");
                  closeAll();
                }}
                icon={<AlignLeft className="size-3.5" />}
                label="Format SQL Statement"
                shortcut="Ctrl+Alt+L"
              />
              <CommandItem
                onSelect={() => {
                  openNewConsole();
                  closeAll();
                }}
                icon={<FilePlus2 className="size-3.5" />}
                label="New Query Console"
                shortcut="Ctrl+N"
              />
              <CommandItem
                onSelect={() => {
                  closeAll();
                  openConnectionDialog(null);
                }}
                icon={<Plus className="size-3.5" />}
                label="New Database Connection..."
              />
              <CommandItem
                onSelect={() => {
                  toggleExplorer();
                  closeAll();
                }}
                icon={<Database className="size-3.5" />}
                label="Toggle Database Explorer"
              />
              <CommandItem
                onSelect={() => {
                  toggleResultsPanel();
                  closeAll();
                }}
                icon={<Table2 className="size-3.5" />}
                label="Toggle Query Results Panel"
              />
              <CommandItem
                onSelect={() => {
                  toggleRightToolWindow("history");
                  closeAll();
                }}
                icon={<History className="size-3.5" />}
                label="Open Query History"
              />
              <CommandItem
                onSelect={() => {
                  closeAll();
                  setSettingsDialogOpen(true);
                }}
                icon={<Settings className="size-3.5" />}
                label="Open Settings / Preferences"
              />
              <CommandItem
                onSelect={() => {
                  setTheme(theme === "light" ? "dark" : "light");
                  closeAll();
                }}
                icon={<SunMoon className="size-3.5" />}
                label="Switch Dark / Light Theme"
              />
            </Command.Group>

            {/* Database Objects (Tables & Columns) */}
            <Command.Group
              heading="Database Objects"
              className="text-muted-foreground px-1 py-1 text-[10px] font-medium"
            >
              {connections.flatMap((conn) =>
                conn.databases.flatMap((db) =>
                  db.schemas.flatMap((sch) =>
                    sch.tables.flatMap((tbl) => [
                      <CommandItem
                        key={`tbl-${conn.id}-${sch.name}-${tbl.name}`}
                        onSelect={() => {
                          openTableTab(conn.id, db.name, sch.name, tbl.name);
                          closeAll();
                        }}
                        icon={<Table2 className="size-3.5 text-[#6897BB]" />}
                        label={`${sch.name}.${tbl.name}`}
                        shortcut={conn.name}
                      />,
                      ...tbl.columns.map((col) => (
                        <CommandItem
                          key={`col-${conn.id}-${sch.name}-${tbl.name}-${col.name}`}
                          onSelect={() => {
                            openNewConsole(
                              conn.id,
                              db.name,
                              sch.name,
                              `SELECT ${col.name} FROM ${sch.name}.${tbl.name} LIMIT 25;\n`,
                              `${tbl.name}.${col.name}.sql`,
                            );
                            closeAll();
                          }}
                          icon={<Columns3 className="text-muted-foreground size-3.5" />}
                          label={`${tbl.name}.${col.name}`}
                          shortcut={col.dataType}
                        />
                      )),
                    ]),
                  ),
                ),
              )}
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

function CommandItem({
  icon,
  label,
  shortcut,
  onSelect,
}: {
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  onSelect: () => void;
}) {
  return (
    <Command.Item
      onSelect={onSelect}
      className="text-foreground aria-selected:bg-ide-selection flex cursor-pointer items-center justify-between rounded-[3px] px-2 py-1.5 text-xs"
    >
      <div className="flex items-center gap-2">
        {icon}
        <span>{label}</span>
      </div>
      {shortcut && (
        <span className="text-muted-foreground font-mono text-[10px]">{shortcut}</span>
      )}
    </Command.Item>
  );
}
