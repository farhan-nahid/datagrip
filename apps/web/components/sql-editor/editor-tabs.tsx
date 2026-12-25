"use client";

import { FileCode2, Plus, Table2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEditorStore } from "@/stores/editor-store";

export function EditorTabs() {
  const { tabs, activeTabId, setActiveTab, closeTab, openNewConsole } = useEditorStore();

  return (
    <div className="border-ide-border bg-ide-panel flex h-8 w-full shrink-0 items-center overflow-x-auto border-b">
      <div
        role="tablist"
        aria-label="SQL Editor Tabs"
        className="flex h-full items-center"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              role="tab"
              tabIndex={0}
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "group border-ide-border relative flex h-full cursor-pointer items-center gap-1.5 border-r px-2.5 text-xs transition-colors",
                isActive
                  ? "bg-ide-surface text-foreground"
                  : "bg-ide-panel text-muted-foreground hover:bg-ide-hover hover:text-foreground",
              )}
            >
              {isActive && (
                <span className="bg-ide-accent absolute inset-x-0 top-0 h-[2px]" />
              )}
              {tab.type === "table" ? (
                <Table2 className="size-3.5 shrink-0 text-[#6897BB]" />
              ) : (
                <FileCode2 className="text-ide-green size-3.5 shrink-0" />
              )}
              <span className="max-w-[160px] truncate">{tab.title}</span>
              {tab.isDirty && (
                <span
                  className="bg-ide-accent size-1.5 rounded-full"
                  title="Unsaved changes"
                />
              )}
              {tabs.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                  className="hover:bg-ide-hover ml-0.5 rounded-[2px] p-0.5 opacity-0 transition-opacity group-hover:opacity-100"
                  aria-label={`Close ${tab.title}`}
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => openNewConsole()}
        className="text-muted-foreground hover:bg-ide-hover hover:text-foreground flex h-full items-center justify-center px-2 transition-colors"
        title="New Query Console (Ctrl+N)"
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}
