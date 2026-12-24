"use client";

import * as React from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { toast } from "sonner";
import { GlobalCommandPalette } from "@/components/command-palette/command-palette";
import { ConnectionDialog } from "@/components/connections/connection-dialog";
import { DropDatabaseDialog } from "@/components/database-explorer/dialogs/drop-database-dialog";
import { ExplorerDialogs } from "@/components/database-explorer/dialogs/explorer-dialogs";
import { ImportDataDialog } from "@/components/database-explorer/dialogs/import-data-dialog";
import { ManageDatabasesDialog } from "@/components/database-explorer/dialogs/manage-databases-dialog";
import { ReconnectPasswordDialog } from "@/components/database-explorer/dialogs/reconnect-password-dialog";
import { SchemaToolsDialog } from "@/components/database-explorer/dialogs/schema-tools-dialog";
import { TableDesignerDialog } from "@/components/database-explorer/dialogs/table-designer-dialog";
import { DatabaseExplorer } from "@/components/database-explorer/explorer";
import { StatusBar } from "@/components/layout/status-bar";
import { LeftToolRail, RightToolRail } from "@/components/layout/tool-window-rail";
import { TopNavbar } from "@/components/layout/top-navbar";
import { ResultsPanel } from "@/components/results/results-panel";
import { SettingsDialog } from "@/components/settings/settings-dialog";
import { DdlDialog } from "@/components/shared/ddl-dialog";
import { SqlEditorWorkspace } from "@/components/sql-editor/editor";
import { ThemeSync } from "@/components/theme-sync";
import { RightToolPanel } from "@/components/tool-windows/right-tool-panel";
import { useEditorStore } from "@/stores/editor-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

export function AppShell() {
  const {
    showExplorer,
    showResultsPanel,
    rightToolWindow,
    explorerWidthPct,
    editorHeightPct,
    rightPanelWidthPct,
    setPanelLayout,
    manageDatabasesDialog,
    dropDatabaseDialog,
    reconnectDialog,
    tableDesignerDialog,
    importDataDialog,
    schemaToolsDialog,
    setCommandPaletteOpen,
    setSearchEverywhereOpen,
    toggleRightToolWindow,
  } = useWorkspaceStore();

  const { openNewConsole, saveActiveTab } = useEditorStore();

  const horizontalDefaultLayout = React.useMemo<Record<string, number>>(() => {
    const layout: Record<string, number> = {};
    let used = 0;
    if (showExplorer) {
      layout.explorer = explorerWidthPct;
      used += explorerWidthPct;
    }
    if (rightToolWindow) {
      layout["right-tool"] = rightPanelWidthPct;
      used += rightPanelWidthPct;
    }
    layout["center-workspace"] = Math.max(1, 100 - used);
    return layout;
  }, [showExplorer, explorerWidthPct, rightToolWindow, rightPanelWidthPct]);

  const verticalDefaultLayout = React.useMemo<Record<string, number>>(() => {
    const layout: Record<string, number> = {
      "sql-editor": showResultsPanel ? editorHeightPct : 100,
    };
    if (showResultsPanel) {
      layout["results-panel"] = Math.max(1, 100 - editorHeightPct);
    }
    return layout;
  }, [showResultsPanel, editorHeightPct]);

  // Global IDE keyboard shortcuts
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (!ctrl) return;

      const key = e.key.toLowerCase();

      if (e.shiftKey && key === "p") {
        e.preventDefault();
        setCommandPaletteOpen(true);
        return;
      }
      if (e.shiftKey && key === "a") {
        e.preventDefault();
        setSearchEverywhereOpen(true);
        return;
      }
      if (!e.shiftKey && key === "n") {
        e.preventDefault();
        openNewConsole();
        return;
      }
      if (!e.shiftKey && key === "e") {
        e.preventDefault();
        toggleRightToolWindow("files");
        return;
      }
      if (!e.shiftKey && key === "s") {
        e.preventDefault();
        saveActiveTab();
        toast.success("Console saved");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    setCommandPaletteOpen,
    setSearchEverywhereOpen,
    openNewConsole,
    toggleRightToolWindow,
    saveActiveTab,
  ]);

  return (
    <div className="bg-background text-foreground flex h-screen w-screen flex-col overflow-hidden">
      <TopNavbar />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <LeftToolRail />

        <div className="min-w-0 flex-1">
          <Group
            orientation="horizontal"
            className="h-full w-full"
            defaultLayout={horizontalDefaultLayout}
            onLayoutChanged={(layout, meta) => {
              if (!meta.isUserInteraction) return;
              const requested = meta.requestedLayout ?? layout;
              const exp = requested.explorer;
              const right = requested["right-tool"];
              if (exp !== undefined || right !== undefined) {
                setPanelLayout({
                  ...(exp !== undefined ? { explorerWidthPct: Math.round(exp) } : {}),
                  ...(right !== undefined
                    ? { rightPanelWidthPct: Math.round(right) }
                    : {}),
                });
              }
            }}
          >
            {showExplorer && (
              <>
                <Panel
                  id="explorer"
                  defaultSize={`${explorerWidthPct}%`}
                  minSize={150}
                  maxSize="55%"
                >
                  <DatabaseExplorer />
                </Panel>
                <Separator className="bg-ide-border hover:bg-ide-accent data-[resize-handle-active]:bg-ide-accent w-[3px] transition-colors" />
              </>
            )}

            <Panel id="center-workspace" minSize={180}>
              <Group
                orientation="vertical"
                className="h-full w-full"
                defaultLayout={verticalDefaultLayout}
                onLayoutChanged={(layout, meta) => {
                  if (!meta.isUserInteraction) return;
                  const requested = meta.requestedLayout ?? layout;
                  const ed = requested["sql-editor"];
                  if (ed !== undefined && showResultsPanel) {
                    setPanelLayout({ editorHeightPct: Math.round(ed) });
                  }
                }}
              >
                <Panel
                  id="sql-editor"
                  defaultSize={showResultsPanel ? `${editorHeightPct}%` : "100%"}
                  minSize={150}
                >
                  <SqlEditorWorkspace />
                </Panel>

                {showResultsPanel && (
                  <>
                    <Separator className="bg-ide-border hover:bg-ide-accent data-[resize-handle-active]:bg-ide-accent h-[3px] transition-colors" />
                    <Panel
                      id="results-panel"
                      defaultSize={`${100 - editorHeightPct}%`}
                      minSize={140}
                    >
                      <ResultsPanel />
                    </Panel>
                  </>
                )}
              </Group>
            </Panel>

            {rightToolWindow && (
              <>
                <Separator className="bg-ide-border hover:bg-ide-accent data-[resize-handle-active]:bg-ide-accent w-[3px] transition-colors" />
                <Panel
                  id="right-tool"
                  defaultSize={`${rightPanelWidthPct}%`}
                  minSize={220}
                  maxSize="40%"
                >
                  <RightToolPanel />
                </Panel>
              </>
            )}
          </Group>
        </div>

        <RightToolRail />
      </div>

      <StatusBar />

      {/* Global Theme & Dialogs */}
      <ThemeSync />
      <ConnectionDialog />
      <GlobalCommandPalette />
      <DdlDialog />
      <ExplorerDialogs />
      <SettingsDialog />
      <ManageDatabasesDialog
        key={`manage-db-${manageDatabasesDialog.open}-${manageDatabasesDialog.connectionId}`}
      />
      <DropDatabaseDialog
        key={`drop-db-${dropDatabaseDialog.open}-${dropDatabaseDialog.databaseName}`}
      />
      <ReconnectPasswordDialog
        key={`reconnect-${reconnectDialog.open}-${reconnectDialog.connectionId}`}
      />
      <TableDesignerDialog
        key={`tbl-designer-${tableDesignerDialog.open}-${tableDesignerDialog.schema}`}
      />
      <ImportDataDialog
        key={`import-${importDataDialog.open}-${importDataDialog.tableName}-${importDataDialog.format}`}
      />
      <SchemaToolsDialog
        key={`schema-tools-${schemaToolsDialog.open}-${schemaToolsDialog.mode}-${schemaToolsDialog.schema}`}
      />
    </div>
  );
}
