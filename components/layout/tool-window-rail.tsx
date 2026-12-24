"use client"

import * as React from "react"
import {
  Database,
  FileCode,
  History,
  ListTodo,
  PanelBottom,
  Server,
  Terminal,
  Wrench,
} from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { useWorkspaceStore, type RightToolWindow } from "@/stores/workspace-store"

export function LeftToolRail() {
  const { showExplorer, toggleExplorer, showResultsPanel, toggleResultsPanel, setActiveBottomTab } =
    useWorkspaceStore()

  return (
    <aside className="flex w-8 shrink-0 flex-col items-center justify-between border-r border-ide-border bg-ide-panel py-1.5">
      <div className="flex flex-col items-center gap-1">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={toggleExplorer}
                className={cn(
                  "flex size-6 items-center justify-center rounded-[3px] text-muted-foreground transition-colors hover:bg-ide-hover hover:text-foreground",
                  showExplorer && "bg-ide-selection text-foreground"
                )}
              />
            }
          >
            <Database className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent side="right">Database Explorer</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={() => setActiveBottomTab("services")}
                className="flex size-6 items-center justify-center rounded-[3px] text-muted-foreground transition-colors hover:bg-ide-hover hover:text-foreground"
              />
            }
          >
            <Server className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent side="right">Services</TooltipContent>
        </Tooltip>
      </div>

      <div className="flex flex-col items-center gap-1">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={toggleResultsPanel}
                className={cn(
                  "flex size-6 items-center justify-center rounded-[3px] text-muted-foreground transition-colors hover:bg-ide-hover hover:text-foreground",
                  showResultsPanel && "bg-ide-selection text-foreground"
                )}
              />
            }
          >
            <PanelBottom className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent side="right">Toggle Results Panel</TooltipContent>
        </Tooltip>
      </div>
    </aside>
  )
}

export function RightToolRail() {
  const { rightToolWindow, toggleRightToolWindow } = useWorkspaceStore()

  const items: { id: Exclude<RightToolWindow, null>; label: string; icon: React.ReactNode }[] = [
    { id: "structure", label: "Structure", icon: <Wrench className="size-3.5" /> },
    { id: "history", label: "Query History", icon: <History className="size-3.5" /> },
    { id: "files", label: "Files", icon: <FileCode className="size-3.5" /> },
    { id: "todo", label: "TODO", icon: <ListTodo className="size-3.5" /> },
    { id: "terminal", label: "Terminal", icon: <Terminal className="size-3.5" /> },
  ]

  return (
    <aside className="flex w-8 shrink-0 flex-col items-center gap-1 border-l border-ide-border bg-ide-panel py-1.5">
      {items.map((item) => (
        <Tooltip key={item.id}>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={() => toggleRightToolWindow(item.id)}
                className={cn(
                  "flex size-6 items-center justify-center rounded-[3px] text-muted-foreground transition-colors hover:bg-ide-hover hover:text-foreground",
                  rightToolWindow === item.id && "bg-ide-selection text-foreground"
                )}
              />
            }
          >
            {item.icon}
          </TooltipTrigger>
          <TooltipContent side="left">{item.label}</TooltipContent>
        </Tooltip>
      ))}
    </aside>
  )
}
