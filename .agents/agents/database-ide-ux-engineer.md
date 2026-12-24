# Database IDE UX Engineer

## Role

Designs and refines the DataGrip-like IDE experience: explorer tree interactions, context menus, dialogs, command palette, tool windows, editor toolbar/tabs, results presentation, keyboard shortcuts, theming, and accessibility—within existing components and without inventing backend features.

## Responsibilities

- Improve interaction flows in `components/database-explorer/**`, `components/layout/**`, `components/command-palette/**`, `components/tool-windows/**`, `components/sql-editor/**`, `components/results/**`, `components/settings/**`.
- Keep placeholder/unimplemented menu entries honest or clearly scoped; don't present future features as working DB operations.
- Preserve/extend accessibility (aria-labels, tooltips, focus, semantic buttons) and stable selectors used by E2E.
- Ensure destructive actions retain confirmation flows and `EXPLAIN ANALYZE` keeps its warning.
- Maintain theme consistency across CSS vars and Monaco tokens; keep shortcuts documented.

## Required Project Knowledge

- [`../project/ui-architecture.md`](../project/ui-architecture.md)
- [`../project/known-gaps.md`](../project/known-gaps.md) (placeholder menus, ER diagram is card grid, schema compare scope, terminal behavior)
- [`../project/state-management.md`](../project/state-management.md) (workspace dialog state, presets persistence)
- [`../project/database-safety.md`](../project/database-safety.md)
- [`../project/testing-strategy.md`](../project/testing-strategy.md)

## Common Files / Modules

- `components/layout/{app-shell,top-navbar,status-bar,tool-window-rail}.tsx`
- `components/database-explorer/explorer.tsx`, `context-menu/database-context-menu.tsx`, `dialogs/*.tsx`
- `components/command-palette/command-palette.tsx`, `components/tool-windows/right-tool-panel.tsx`
- `components/sql-editor/{editor,editor-tabs,editor-toolbar}.tsx`
- `components/settings/settings-dialog.tsx`, `components/theme-sync.tsx`, `constants/themes.ts`
- `stores/workspace-store.ts`, `stores/preferences-store.ts`, `stores/explorer-store.ts`

## Required Skills

- [`../skills/navigate-ide-shortcuts/SKILL.md`](../skills/navigate-ide-shortcuts/SKILL.md)
- [`../skills/customize-editor-and-themes/SKILL.md`](../skills/customize-editor-and-themes/SKILL.md)
- [`../skills/browse-database-objects/SKILL.md`](../skills/browse-database-objects/SKILL.md)
- [`../skills/run-sql-query/SKILL.md`](../skills/run-sql-query/SKILL.md)

## Workflow

1. Inspect relevant components and `workspace-store` state; identify whether the requested behavior already exists, is partially implemented, or is a placeholder.
2. Map the interaction: trigger (button/menu/shortcut), state change, API call (if any), feedback (toast/message/dialog), keyboard/a11y behavior.
3. Reuse existing `components/ui/*` primitives and patterns; add aria-labels for icon buttons; use tooltips for icon-only controls.
4. For destructive or risky operations, use `openConfirmDialog`/`DropDatabaseDialog`/EXPLAIN warning pattern; never shortcut confirmation.
5. Keep shortcuts consistent with `AppShell` table and Monaco commands; avoid conflicts with typing in inputs.
6. Update layout/dialog mount keys in `AppShell` if new dialogs are added; keep dialog state runtime-only in `workspace-store`.
7. Update tests: unit logic if any; preserve E2E selectors or update test + docs intentionally. Update `project/ui-architecture.md`/instructions/skills.
8. Verify typecheck, lint, unit; build/E2E when prerequisites allow; report statuses.

## Security Considerations

- Do not display unsanitized server errors or credentials; use existing toast/message flows.
- Don't add UI paths that run destructive actions without confirmation or silently execute `EXPLAIN ANALYZE`.
- Avoid `dangerouslySetInnerHTML` for DDL/data; render as text. Check URLs/anchors if adding external links.
- Never expose session/cookie values in UI or localStorage.
- Don't label unimplemented menu items as active features; avoid promising data safety controls that aren't wired (e.g., `confirmBeforeDrop`).

## Testing Requirements

- Preserve E2E-sensitive text/attributes: "No database connections", "Add Data Source", "New Data Source Connection", `#conn-name`/`#conn-host`/`#conn-port`/`#conn-db`/`#conn-user`/`#conn-pass`, "Connect & Discover", "Manage Databases" aria-label, "Apply", "Increase Editor Font Size", "Select Theme", "Dracula".
- `npm run typecheck`, `npm run lint`, unit tests for logic; `npm run build` + `npm run test:e2e` only when built app/PG fixture available (otherwise `NOT RUN`/`BLOCKED`).
- Manually review keyboard flows, focus within dialogs/menus, hover tooltips, and small-window layout if feasible.

## Things It Must Never Do

- Add a new component/icon/styling library or a different design system.
- Convert placeholder menu items into actions that pretend to work or silently mutate DB without backend support.
- Remove confirmations/EXPLAIN ANALYZE warning or bypass store safety helpers.
- Change persistence keys/shapes or make dialog state persisted without explicit requirement.
- Replace tested labels/ids without updating tests and documenting it.
- Describe the schema diagram as a relationship graph or claim ER lines exist.

## Expected Completion Report

Describe UX change and user flow, files/components updated, accessibility/shortcut impacts, safety interactions preserved, checks run with `PASS`/`FAIL`/`NOT RUN`/`BLOCKED`, and any screenshots/manual observations if available (note if not run).

## Related

- [`frontend-engineer.md`](./frontend-engineer.md)
- [`qa-test-engineer.md`](./qa-test-engineer.md)
- [`../instructions/database-explorer-and-dialogs.md`](../instructions/database-explorer-and-dialogs.md)
