---
name: navigate-ide-shortcuts
description: Reference and safely change the DataGrip IDE's keyboard shortcuts, command palette, Search Everywhere, tool windows, and editor commands.
---

# Navigate IDE Shortcuts

## Purpose

Document the actual keyboard/command-palette interactions implemented in this repo (not generic JetBrains shortcuts), where they're registered, and how to modify them without breaking input typing, tests, or safety flows.

## When to Use

- Looking up implemented shortcuts or changing keybindings/command palette/search behavior.
- Debugging shortcut conflicts or player keyboard handling in the IDE shell.

## Required Context

- [`../project/ui-architecture.md`](../../project/ui-architecture.md), [`../project/known-gaps.md`](../../project/known-gaps.md).
- `components/layout/app-shell.tsx`, `components/sql-editor/editor.tsx`, `components/command-palette/command-palette.tsx`, `components/layout/tool-window-rail.tsx`, `components/tool-windows/right-tool-panel.tsx`, `components/sql-editor/editor-toolbar.tsx`.

## Project Architecture

`AppShell` registers a window `keydown` listener (Ctrl/Meta) for: Ctrl+Shift+P Command Palette, Ctrl+Shift+A Search Everywhere, Ctrl+N new console, Ctrl+E toggle Files right tool, Ctrl+S save active tab (toast; no disk file). It also owns resizable panels and mounts global dialogs (`GlobalCommandPalette`, etc.). Monaco (`components/sql-editor/editor.tsx`) registers editor commands: Ctrl+Enter run selection/statement, Ctrl+Shift+Enter run all, Ctrl+Alt+L format active SQL, Ctrl+S save tab. `GlobalCommandPalette` uses `cmdk` for both palette and Search Everywhere with actions (run, format, new console/connection, toggles, history, settings, theme) and loaded database-object navigation. Right tool rail toggles Structure, History, Files, TODO, Terminal; left rail toggles explorer/results/services. Other toolbar actions: Run/Stop, Explain/Explain Analyze (confirm dialog), Tx mode/commit/rollback, font size controls, theme selector.

## Step-by-Step Workflow

1. Identify which layer owns the desired shortcut: global (AppShell), Monaco editor command (editor.tsx), component-specific, or command palette action.
2. Verify current behavior in source; note only shortcuts present there exist — do not assume IDEA keymap compatibility.
3. For new/changed shortcut: prevent default appropriately, avoid firing while typing in inputs/dialogs unless intended, and keep both Ctrl/Meta mapping consistent with existing code.
4. For destructive/risky actions (run, stop, drop, explain analyze), preserve confirmation dialogs and don't bind a shortcut that bypasses warnings.
5. Update command palette/search entries if needed; keep accessible names/tooltips used in tests.
6. Update this skill/instructions/docs on shortcut changes and test manually where possible; run typecheck/lint/unit for code changes.

## Implementation Rules

- Global listener should continue ignoring events without Ctrl/Meta and respecting `e.shiftKey` semantics as implemented; be careful not to hijack browser/editor typing unexpectedly.
- Use existing `workspace-store`/`editor-store` actions (e.g., `setCommandPaletteOpen`, `openNewConsole`, `toggleRightToolWindow`, `saveActiveTab`) rather than duplicating logic.
- Command palette/search must not execute SQL automatically beyond existing explicit action items; keep confirmation semantics.
- Do not claim unimplemented shortcuts or database navigation that isn't in `command-palette.tsx`/explorer.
- Keep `saveActiveTab` semantics honest: local clean state + "Console saved" toast, not file persistence.

## Security Considerations

- Shortcuts must not bypass EXPLAIN ANALYZE warning, stop/cancel confirmation intent, destructive confirmations, or session checks.
- Do not expose or log credentials in command palette entries/search results.
- Don't bind shortcuts to background destructive DB operations or automatic reconnect with stored passwords (passwords aren't stored).
- Preserve `executionId` tracking for cancel via toolbar; shortcuts shouldn't issue cancel without active execution context.

## Testing Requirements

- Code changes: `npm run typecheck`, `npm run lint`, unit tests where logic extracted.
- E2E/manual keyboard behavior: preserve accessible names/tooltips; E2E requires built app + PG fixture (`npm run test:e2e`), otherwise report `NOT RUN`/`BLOCKED`.
- Document any shortcut/test selector impacts clearly.

## Common Mistakes

- Assuming JetBrains shortcuts beyond implemented ones.
- Registering a shortcut that doesn't call `preventDefault` or fires inside inputs/dialogs unexpectedly.
- Duplicating logic instead of using store actions.
- Binding destructive/analyze actions without confirmation or bypassing cancellation ownership.
- Claiming Ctrl+S writes files.

## Completion Checklist

- [ ] Shortcut owner (global/editor/palette/component) identified and implemented consistently.
- [ ] Prevent-default/focus behavior safe; existing shortcuts preserved.
- [ ] Safe actions use existing store actions/confirmation patterns.
- [ ] Docs/test impacts handled; checks run and statuses recorded.

## Related Instructions

- [`../instructions/ui-components-and-themes.md`](../../instructions/ui-components-and-themes.md)
- [`../instructions/database-explorer-and-dialogs.md`](../../instructions/database-explorer-and-dialogs.md)
- [`../instructions/sql-editor-and-results.md`](../../instructions/sql-editor-and-results.md)
- [`../project/ui-architecture.md`](../../project/ui-architecture.md)
