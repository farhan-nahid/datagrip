"use client"

import * as React from "react"
import { FileCode2, Plus, Table2, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { useEditorStore } from "@/stores/editor-store"

export function EditorTabs() {
  const { tabs, activeTabId, setActiveTab, closeTab, openNewConsole } = useEditorStore()

  return (
    <div className="flex h-8 w-full shrink-0 items-center overflow-x-auto border-b border-ide-border bg-ide-panel">
      <div className="flex h-full items-center">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId
          return (
            <div
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "group relative flex h-full cursor-pointer items-center gap-1.5 border-r border-ide-border px-2.5 text-xs transition-colors",
                isActive
                  ? "bg-ide-surface text-foreground"
                  : "bg-ide-panel text-muted-foreground hover:bg-ide-hover hover:text-foreground"
              )}
            >
              {isActive && (
                <span className="absolute inset-x-0 top-0 h-[2px] bg-ide-accent" />
              )}
              {tab.type === "table" ? (
                <Table2 className="size-3.5 shrink-0 text-[#6897BB]" />
              ) : (
                <FileCode2 className="size-3.5 shrink-0 text-ide-green" />
              )}
              <span className="max-w-[160px] truncate">{tab.title}</span>
              {tab.isDirty && (
                <span className="size-1.5 rounded-full bg-ide-accent" title="Unsaved changes" />
              )}
              {tabs.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    closeTab(tab.id)
                  }}
                  className="ml-0.5 rounded-[2px] p-0.5 opacity-0 transition-opacity hover:bg-ide-hover group-hover:opacity-100"
                  aria-label={`Close ${tab.title}`}
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          )
        })}
      </div>

      <button
        type="button"
        onClick={() => openNewConsole()}
        className="flex h-full items-center justify-center px-2 text-muted-foreground transition-colors hover:bg-ide-hover hover:text-foreground"
        title="New Query Console (Ctrl+N)"
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  )
}
