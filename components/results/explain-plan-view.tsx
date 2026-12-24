"use client"

import * as React from "react"
import { ChevronDown, ChevronRight, GitFork } from "lucide-react"
import { cn } from "@/lib/utils"
import type { ExplainPlanNode } from "@/types/database"

export function ExplainPlanView({ plan }: { plan: ExplainPlanNode | null }) {
  const [selectedNode, setSelectedNode] = React.useState<ExplainPlanNode | null>(null)
  const activeNode = selectedNode ?? plan

  if (!plan) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
        Click &ldquo;Explain&rdquo; or &ldquo;Explain Analyze&rdquo; in the SQL toolbar to inspect the execution plan.
      </div>
    )
  }

  return (
    <div className="flex h-full bg-ide-surface font-mono text-xs">
      <div className="min-w-0 flex-1 overflow-auto p-3">
        <div className="mb-2 flex items-center justify-between border-b border-ide-border pb-1.5 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-1.5 font-sans font-medium text-foreground">
            <GitFork className="size-3.5 text-ide-accent" />
            Execution Plan Tree
          </div>
          <span>
            Total Cost: {plan.costTotal.toFixed(2)} | Est. Rows: {plan.rows}
            {plan.actualTimeMs !== undefined ? ` | Actual Time: ${plan.actualTimeMs.toFixed(2)} ms` : ""}
          </span>
        </div>
        <PlanNodeRow
          node={plan}
          depth={0}
          maxCost={Math.max(plan.costTotal, 1)}
          selectedId={activeNode?.id}
          onSelect={setSelectedNode}
        />
      </div>

      {/* Node Properties Sidebar */}
      {activeNode && (
        <div className="w-64 shrink-0 overflow-auto border-l border-ide-border bg-ide-panel p-2.5 text-[11px]">
          <div className="mb-2 border-b border-ide-border pb-1 font-sans text-xs font-semibold text-foreground">
            Node Properties
          </div>
          <div className="space-y-1">
            <DetailRow label="Operation" value={activeNode.operation} />
            {activeNode.relation && <DetailRow label="Relation" value={activeNode.relation} />}
            {activeNode.indexName && <DetailRow label="Index" value={activeNode.indexName} />}
            <DetailRow label="Startup Cost" value={activeNode.costStartup.toFixed(2)} />
            <DetailRow label="Total Cost" value={activeNode.costTotal.toFixed(2)} />
            <DetailRow label="Est. Rows" value={String(activeNode.rows)} />
            <DetailRow label="Row Width" value={`${activeNode.width} B`} />
            {activeNode.actualRows !== undefined && (
              <DetailRow label="Actual Rows" value={String(activeNode.actualRows)} />
            )}
            {activeNode.actualTimeMs !== undefined && (
              <DetailRow label="Actual Time" value={`${activeNode.actualTimeMs.toFixed(3)} ms`} />
            )}
            {activeNode.loops !== undefined && (
              <DetailRow label="Loops" value={String(activeNode.loops)} />
            )}
            {activeNode.filter && (
              <div className="pt-1">
                <div className="text-[10px] text-muted-foreground">Condition / Filter</div>
                <div className="mt-0.5 break-all rounded-[2px] bg-ide-surface p-1.5 text-[10px] text-foreground">
                  {activeNode.filter}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-ide-border/40 py-0.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground">{value}</span>
    </div>
  )
}

function PlanNodeRow({
  node,
  depth,
  maxCost,
  selectedId,
  onSelect,
}: {
  node: ExplainPlanNode
  depth: number
  maxCost: number
  selectedId?: string
  onSelect: (node: ExplainPlanNode) => void
}) {
  const [expanded, setExpanded] = React.useState(true)
  const costPct = Math.min(100, Math.round((node.costTotal / maxCost) * 100))

  return (
    <div>
      <div
        onClick={() => onSelect(node)}
        style={{ paddingLeft: `${depth * 18}px` }}
        className={cn(
          "flex cursor-pointer items-center justify-between rounded-[3px] py-1 pr-2",
          selectedId === node.id ? "bg-ide-selection" : "hover:bg-ide-hover"
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setExpanded((ex) => !ex)
            }}
            className={cn(
              "flex size-4 shrink-0 items-center justify-center text-muted-foreground",
              node.children.length === 0 && "invisible"
            )}
          >
            {expanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
          </button>
          <span className="font-semibold text-[#CF8E6D]">{node.operation}</span>
          {node.relation && <span className="text-[#6AAB73]">on {node.relation}</span>}
          {node.indexName && (
            <span className="rounded-[2px] bg-ide-accent/15 px-1 text-[10px] text-ide-accent">
              using {node.indexName}
            </span>
          )}
          {node.filter && (
            <span className="truncate text-[11px] text-muted-foreground">({node.filter})</span>
          )}
        </div>

        <div className="ml-4 flex shrink-0 items-center gap-3 text-[11px] text-muted-foreground">
          <span>rows={node.actualRows ?? node.rows}</span>
          <span>
            cost={node.costStartup}..{node.costTotal}
          </span>
          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-ide-accent"
              style={{ width: `${Math.max(6, costPct)}%` }}
            />
          </div>
        </div>
      </div>

      {expanded &&
        node.children.map((child) => (
          <PlanNodeRow
            key={child.id}
            node={child}
            depth={depth + 1}
            maxCost={maxCost}
            selectedId={selectedId}
            onSelect={onSelect}
          />
        ))}
    </div>
  )
}
