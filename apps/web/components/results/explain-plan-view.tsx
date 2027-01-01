"use client";

import type { ExplainPlanNode } from "@datagrip/contracts";
import { ChevronDown, ChevronRight, GitFork } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

export function ExplainPlanView({ plan }: { plan: ExplainPlanNode | null }) {
  const [selectedNode, setSelectedNode] = React.useState<ExplainPlanNode | null>(null);
  const activeNode = selectedNode ?? plan;

  if (!plan) {
    return (
      <div className="text-muted-foreground flex h-full items-center justify-center text-xs">
        Click &ldquo;Explain&rdquo; or &ldquo;Explain Analyze&rdquo; in the SQL toolbar to
        inspect the execution plan.
      </div>
    );
  }

  return (
    <div className="bg-ide-surface flex h-full font-mono text-xs">
      <div className="min-w-0 flex-1 overflow-auto p-3">
        <div className="border-ide-border text-muted-foreground mb-2 flex items-center justify-between border-b pb-1.5 text-[11px]">
          <div className="text-foreground flex items-center gap-1.5 font-sans font-medium">
            <GitFork className="text-ide-accent size-3.5" />
            Execution Plan Tree
          </div>
          <span>
            Total Cost: {plan.costTotal.toFixed(2)} | Est. Rows: {plan.rows}
            {plan.actualTimeMs !== undefined
              ? ` | Actual Time: ${plan.actualTimeMs.toFixed(2)} ms`
              : ""}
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
        <div className="border-ide-border bg-ide-panel w-64 shrink-0 overflow-auto border-l p-2.5 text-[11px]">
          <div className="border-ide-border text-foreground mb-2 border-b pb-1 font-sans text-xs font-semibold">
            Node Properties
          </div>
          <div className="space-y-1">
            <DetailRow label="Operation" value={activeNode.operation} />
            {activeNode.relation && (
              <DetailRow label="Relation" value={activeNode.relation} />
            )}
            {activeNode.indexName && (
              <DetailRow label="Index" value={activeNode.indexName} />
            )}
            <DetailRow label="Startup Cost" value={activeNode.costStartup.toFixed(2)} />
            <DetailRow label="Total Cost" value={activeNode.costTotal.toFixed(2)} />
            <DetailRow label="Est. Rows" value={String(activeNode.rows)} />
            <DetailRow label="Row Width" value={`${activeNode.width} B`} />
            {activeNode.actualRows !== undefined && (
              <DetailRow label="Actual Rows" value={String(activeNode.actualRows)} />
            )}
            {activeNode.actualTimeMs !== undefined && (
              <DetailRow
                label="Actual Time"
                value={`${activeNode.actualTimeMs.toFixed(3)} ms`}
              />
            )}
            {activeNode.loops !== undefined && (
              <DetailRow label="Loops" value={String(activeNode.loops)} />
            )}
            {activeNode.filter && (
              <div className="pt-1">
                <div className="text-muted-foreground text-[10px]">
                  Condition / Filter
                </div>
                <div className="bg-ide-surface text-foreground mt-0.5 rounded-[2px] p-1.5 text-[10px] break-all">
                  {activeNode.filter}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-ide-border/40 flex items-center justify-between border-b py-0.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground">{value}</span>
    </div>
  );
}

function PlanNodeRow({
  node,
  depth,
  maxCost,
  selectedId,
  onSelect,
}: {
  node: ExplainPlanNode;
  depth: number;
  maxCost: number;
  selectedId?: string;
  onSelect: (node: ExplainPlanNode) => void;
}) {
  const [expanded, setExpanded] = React.useState(true);
  const costPct = Math.min(100, Math.round((node.costTotal / maxCost) * 100));

  return (
    <div>
      {/* biome-ignore lint/a11y/useSemanticElements: Row contains nested expand/collapse button */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(node)}
        style={{ paddingLeft: `${depth * 18}px` }}
        className={cn(
          "flex cursor-pointer items-center justify-between rounded-[3px] py-1 pr-2",
          selectedId === node.id ? "bg-ide-selection" : "hover:bg-ide-hover",
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((ex) => !ex);
            }}
            className={cn(
              "text-muted-foreground flex size-4 shrink-0 items-center justify-center",
              node.children.length === 0 && "invisible",
            )}
          >
            {expanded ? (
              <ChevronDown className="size-3" />
            ) : (
              <ChevronRight className="size-3" />
            )}
          </button>
          <span className="font-semibold text-[#CF8E6D]">{node.operation}</span>
          {node.relation && <span className="text-[#6AAB73]">on {node.relation}</span>}
          {node.indexName && (
            <span className="bg-ide-accent/15 text-ide-accent rounded-[2px] px-1 text-[10px]">
              using {node.indexName}
            </span>
          )}
          {node.filter && (
            <span className="text-muted-foreground truncate text-[11px]">
              ({node.filter})
            </span>
          )}
        </div>

        <div className="text-muted-foreground ml-4 flex shrink-0 items-center gap-3 text-[11px]">
          <span>rows={node.actualRows ?? node.rows}</span>
          <span>
            cost={node.costStartup}..{node.costTotal}
          </span>
          <div className="bg-muted h-1.5 w-16 overflow-hidden rounded-full">
            <div
              className="bg-ide-accent h-full"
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
  );
}
