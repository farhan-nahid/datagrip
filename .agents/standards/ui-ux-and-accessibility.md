# Standard: UI, UX, and Accessibility

Rules for interface changes in this repository. Reference: [`../project/ui-architecture.md`](../project/ui-architecture.md).

## Visual and Component Language

- Desktop IDE density: dark-first shell with theme CSS vars (`--background`, `--foreground`, `--card`, `--popover`, `--muted`, `--muted-foreground`, `--border`, `--ide-surface`, `--ide-panel`, `--ide-hover`, `--ide-selection`, `--ide-border`, `--ide-accent`). Use `bg-ide-*`, `border-ide-*`, `text-ide-*` utilities and `cn()` from `@/lib/utils`.
- Tailwind v4 utility classes; no new CSS framework or config file.
- Use existing `components/ui/*` primitives (`Dialog`, `AlertDialog`, `DropdownMenu`, `ContextMenu`, `Select`, `Tooltip`, `Switch`, `Checkbox`, `Tabs`, `ScrollArea`, `Button`, `Input`, `Label`, `Badge`) built on `@base-ui/react`. Do not add another UI kit.
- Icons: `lucide-react` for app components; `@tabler/icons-react` only where existing primitives already use it. Keep sizes consistent with neighboring UI (`size-3`, `size-3.5`, etc.).
- Fonts: Inter (`--font-sans`) and JetBrains Mono (`--font-mono`) via `app/layout.tsx`; editor font family preference default `"JetBrains Mono, var(--font-mono), monospace"`.
- Feedback: `toast` from `sonner` for transient success/error/info; output/messages areas for query logs; dialogs for confirmations. Don't use `alert()`/`confirm()`.
- Menus/dialogs mounted globally in `AppShell` with workspace-store state; preserve open/close actions and re-mount `key` patterns for stateful dialogs.
- Resizable panels use `react-resizable-panels`; persist percentages via `workspace-store.setPanelLayout`.

## Accessibility Requirements

- Icon-only buttons must have accessible name via `aria-label` or visible label plus tooltip. Regression example: explorer "Manage Databases" needed `aria-label`.
- Keep tooltips/titles used by tests: "Increase Editor Font Size", "Decrease Editor Font Size", "Reset Editor Font Size", "Select Theme". Theme picker selects by visible text (e.g., "Dracula").
- Dialogs/menus rely on Base UI primitives for focus management/escape/outside click; don't bypass by rendering raw portal/hidden UI without keyboard handling.
- Form inputs in connection dialog keep `<Label>` associations and ids `#conn-name`, `#conn-host`, `#conn-port`, `#conn-db`, `#conn-user`, `#conn-pass`; validation errors should be visible (and accessible).
- Toolbar/action buttons should be disabled appropriately (e.g., Stop only while executing, Run requires active connection) and show loading states (no stuck spinners).
- Keyboard shortcuts documented in [`../skills/navigate-ide-shortcuts/SKILL.md`](../skills/navigate-ide-shortcuts/SKILL.md); preserve global shortcuts and Monaco commands unless task changes them deliberately.

## Safety UX

- Destructive actions (drop/truncate/delete data source/delete rows) require explicit confirmation: `ConfirmDialog` (`openConfirmDialog` with destructive styling) or `DropDatabaseDialog` requiring exact name + maintenance-DB guard in PostgreSQL.
- `EXPLAIN ANALYZE` requires confirmation dialog warning it executes the SQL; keep before `runQuery(undefined, "explain_analyze")`.
- Cancel/Stop should communicate intent and state; don't silently discard staged grid edits without confirmation/revert path.
- Placeholder menu items must not masquerade as working DB mutations; keep honest labels/toasts or hide unsupported engine actions.
- Don't claim unsupported features in UI (SQLite/MSSQL/MongoDB live connections, full ER relationship graph, real XLSX export, full CSV quoting, unwired preferences).

## Error and Empty States

- Empty explorer shows "No database connections" with "Add Data Source"; other empty/loading/error states should be clear and actionable.
- Fetch errors display sanitized API `error` messages via toast/messages; don't render raw HTML or stack traces.
- Keep light/dark/all 10 themes readable (check contrast for new colors; add CSS var + Monaco tokens together in `constants/themes.ts`).

## Verification

- `npm run typecheck`, `npm run lint`, relevant unit tests; `npm run build` and `npm run test:e2e` when prerequisites available (record `NOT RUN`/`BLOCKED` otherwise).
- Manually verify keyboard focus flow, tooltips, accessible names, and layout resizing if possible; report observations honestly.
