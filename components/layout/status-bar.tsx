"use client";

import { CheckCircle2, ChevronRight, Loader2 } from "lucide-react";
import { APP_THEMES } from "@/constants/themes";
import { useConnectionStore } from "@/stores/connection-store";
import { useEditorStore } from "@/stores/editor-store";
import { usePreferencesStore } from "@/stores/preferences-store";

export function StatusBar() {
  const theme = usePreferencesStore((s) => s.theme);
  const { connections, activeConnectionId, activeDatabase, activeSchema } =
    useConnectionStore();
  const { tabs, activeTabId, isExecuting, activeResult } = useEditorStore();

  const activeConnection = connections.find((c) => c.id === activeConnectionId);
  const activeTab = tabs.find((t) => t.id === activeTabId);

  return (
    <footer className="border-ide-border bg-ide-panel text-muted-foreground flex h-6 w-full shrink-0 items-center justify-between border-t px-2.5 text-[11px]">
      {/* Left: Breadcrumbs + Execution Status */}
      <div className="flex items-center gap-2 truncate">
        <div className="flex items-center gap-1 font-mono text-[11px]">
          <span className="text-foreground/80">
            {activeConnection?.name ?? "No Connection"}
          </span>
          <ChevronRight className="size-3 opacity-50" />
          <span>{activeDatabase}</span>
          <ChevronRight className="size-3 opacity-50" />
          <span>{activeSchema}</span>
          {activeTab && (
            <>
              <ChevronRight className="size-3 opacity-50" />
              <span className="text-foreground">{activeTab.title}</span>
            </>
          )}
        </div>

        <span className="bg-ide-border mx-1 hidden h-3 w-px sm:inline-block" />

        {isExecuting ? (
          <span className="text-ide-accent hidden items-center gap-1 sm:inline-flex">
            <Loader2 className="size-3 animate-spin" />
            Executing query...
          </span>
        ) : activeResult ? (
          <span className="text-ide-green hidden items-center gap-1 sm:inline-flex">
            <CheckCircle2 className="size-3" />
            {activeResult.rowCount} rows in {activeResult.executionTimeMs} ms
          </span>
        ) : (
          <span className="hidden sm:inline">Ready</span>
        )}
      </div>

      {/* Right: Editor metadata */}
      <div className="flex items-center gap-3 font-mono text-[11px]">
        <span>
          Ln {activeTab?.cursorLine ?? 1}, Col {activeTab?.cursorColumn ?? 1}
        </span>
        <span className="hidden sm:inline">UTF-8</span>
        <span className="hidden sm:inline">LF</span>
        <span className="hidden md:inline">4 spaces</span>
        <span className="hidden md:inline">{APP_THEMES[theme]?.label ?? theme}</span>
      </div>
    </footer>
  );
}
