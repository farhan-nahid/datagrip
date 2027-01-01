import type { DatabaseEngine, ExplainPlanNode, RowRecord } from "@datagrip/contracts";

interface PgPlanRaw {
  "Node Type"?: string;
  "Relation Name"?: string;
  Alias?: string;
  "Startup Cost"?: number;
  "Total Cost"?: number;
  "Plan Rows"?: number;
  "Plan Width"?: number;
  "Actual Total Time"?: number;
  "Actual Rows"?: number;
  "Actual Loops"?: number;
  Filter?: string;
  "Index Name"?: string;
  "Join Type"?: string;
  "Hash Cond"?: string;
  Plans?: PgPlanRaw[];
}

function mapPgNode(raw: PgPlanRaw, idxPath: string): ExplainPlanNode {
  const op = raw["Join Type"]
    ? `${raw["Node Type"] ?? "Join"} (${raw["Join Type"]})`
    : (raw["Node Type"] ?? "Plan Node");

  const relation = raw["Relation Name"]
    ? raw.Alias && raw.Alias !== raw["Relation Name"]
      ? `${raw["Relation Name"]} ${raw.Alias}`
      : raw["Relation Name"]
    : undefined;

  return {
    id: `plan-${idxPath}`,
    operation: op,
    relation,
    costStartup: Number(raw["Startup Cost"] ?? 0),
    costTotal: Number(raw["Total Cost"] ?? 0),
    rows: Number(raw["Plan Rows"] ?? 0),
    width: Number(raw["Plan Width"] ?? 0),
    actualTimeMs:
      raw["Actual Total Time"] !== undefined
        ? Number(raw["Actual Total Time"])
        : undefined,
    actualRows: raw["Actual Rows"] !== undefined ? Number(raw["Actual Rows"]) : undefined,
    loops: raw["Actual Loops"] !== undefined ? Number(raw["Actual Loops"]) : undefined,
    filter: raw.Filter ?? raw["Hash Cond"],
    indexName: raw["Index Name"],
    children: (raw.Plans ?? []).map((child, i) => mapPgNode(child, `${idxPath}-${i}`)),
  };
}

export function parseExplainRows(
  engine: DatabaseEngine,
  rows: RowRecord[],
): ExplainPlanNode | null {
  if (!rows || rows.length === 0) return null;

  try {
    if (engine === "postgresql") {
      const firstVal = Object.values(rows[0])[0];
      const parsed = typeof firstVal === "string" ? JSON.parse(firstVal) : firstVal;
      const rootEntry = Array.isArray(parsed) ? parsed[0] : parsed;
      const planObj = (rootEntry as { Plan?: PgPlanRaw })?.Plan;
      if (!planObj) return null;
      return mapPgNode(planObj, "0");
    }

    if (engine === "mysql" || engine === "mariadb") {
      const firstVal = Object.values(rows[0])[0];
      const parsed =
        typeof firstVal === "string"
          ? (JSON.parse(firstVal) as {
              query_block?: { cost_info?: { query_cost?: string } };
            })
          : null;
      if (!parsed?.query_block) return null;
      return {
        id: "mysql-root",
        operation: "Query Block",
        costStartup: 0,
        costTotal: Number(parsed.query_block.cost_info?.query_cost ?? 0),
        rows: 0,
        width: 0,
        children: [],
      };
    }
  } catch {
    return null;
  }

  return null;
}
