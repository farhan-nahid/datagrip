---
name: explain-query-plan
description: Inspect and explain SQL query plans in the IDE using EXPLAIN and the confirmation-gated EXPLAIN ANALYZE flow plus the plan tree view.
---

# Explain Query Plan

## Purpose

Explain how to run plain `EXPLAIN` versus `EXPLAIN ANALYZE` in this app, where the SQL wrappers are generated, how plan JSON is parsed into `ExplainPlanNode`, and how to modify this flow without executing statements unexpectedly.

## When to Use

- Investigating slow queries with Query Plan tab.
- Changing EXPLAIN wrapping in `editor-store.ts`, plan parsing in `explain-parser.ts`, or `ExplainPlanView`.
- Adding a new engine or plan visualization.

## Required Context

- [`../project/database-layer.md`](../../project/database-layer.md), [`../project/api-contracts.md`](../../project/api-contracts.md), [`../project/database-safety.md`](../../project/database-safety.md).
- `stores/editor-store.ts` (`runQuery` explain modes), `components/sql-editor/editor-toolbar.tsx`, `components/results/explain-plan-view.tsx`, `lib/database/explain-parser.ts`, `components/results/results-panel.tsx`.

## Project Architecture

The editor toolbar triggers `runQuery(undefined, "explain" | "explain_analyze")`. If SQL does not already start with `EXPLAIN`, `editor-store` wraps it: PostgreSQL `EXPLAIN (FORMAT JSON)` / `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`; MySQL/MariaDB `EXPLAIN FORMAT=JSON` / `EXPLAIN ANALYZE`. Response rows are passed to `parseExplainRows` (`lib/database/explain-parser.ts`) producing `ExplainPlanNode` tree(s) (`plan-...` for PG, `mysql-root` for MySQL) stored as `activeExplainPlan` and displayed in `ExplainPlanView` under the Query Plan bottom tab.

## Step-by-Step Workflow

1. Confirm active connection/engine for the tab.
2. For cost estimation only, use Explain from toolbar (does not execute statement).
3. For actual timing/rows, click Explain Analyze and read the confirmation dialog; only confirm if executing the statement is acceptable (writes included).
4. Inspect Query Plan tab tree and node property sidebar (operation, relation, startup/total cost, plan rows/width, actual time/rows/loops, filter, index name).
5. When changing wrapping/parser, update `parseExplainRows` and parser unit test; ensure PG and MySQL shapes handled distinctly.
6. Verify typecheck/lint/unit; integration tests cover EXPLAIN JSON/ANALYZE against fixtures when available.

## Implementation Rules

- Do not remove the confirmation dialog before `explain_analyze`; any new entry point must also confirm.
- Keep wrapping conditional on existing `EXPLAIN` prefix (avoid double-wrap) and engine-specific.
- Do not parse plans with naive regex; keep structured JSON parsing and map fields to typed `ExplainPlanNode`.
- Keep `activeExplainPlan` runtime-only (editor-store strips `explainPlan` on persistence).
- Plain `EXPLAIN` output formats may vary; only claim JSON parsing where the engine returns JSON (`FORMAT JSON` / `FORMAT=JSON`).

## Security Considerations

- `EXPLAIN ANALYZE` executes the statement — treat it as a mutating action. Never auto-run on selection, save, or tab open.
- Keep SQL within the validated `/api/db/query` path and session-owned connection; do not add a separate unauthenticated explain endpoint.
- Do not expose credentials or raw unsanitized errors from failed explain queries.

## Testing Requirements

- Unit: `parseExplainRows` for PostgreSQL JSON fixture in `tests/database-ide.test.ts`; add MySQL parser tests if parser changes.
- Integration: EXPLAIN JSON/ANALYZE assertions in `tests/integration/db-integration.test.ts` when Docker fixtures are available.
- Run typecheck + lint; record statuses honestly.

## Common Mistakes

- Running `EXPLAIN ANALYZE` without the confirmation warning.
- Wrapping SQL that already starts with `EXPLAIN`, or applying PostgreSQL syntax to MySQL/MariaDB.
- Assuming MySQL plan JSON shape equals PostgreSQL's `Plan` nesting.
- Storing plan trees in localStorage or treating Analyze as read-only.
- Forgetting that tree node ids must be stable/unique (`plan-...`/`mysql-root`).

## Completion Checklist

- [ ] Confirmation before ANALYZE preserved.
- [ ] Engine-specific wrapper and parser handled.
- [ ] Plan rendering and node properties display correctly.
- [ ] Parser tests added/updated and run; statuses recorded.
- [ ] No persistence of plan payloads/secrets.

## Related Instructions

- [`../instructions/sql-editor-and-results.md`](../../instructions/sql-editor-and-results.md)
- [`../instructions/database-safety.md`](../../instructions/database-safety.md)
- [`../project/known-gaps.md`](../../project/known-gaps.md)
