---
name: customize-editor-and-themes
description: Adjust Monaco SQL editor options, keyboard commands, completion, formatting, and the 10-theme system across preferences, CSS variables, and Monaco token colors.
---

# Customize Editor and Themes

## Purpose

Explain how editor preferences, Monaco configuration, SQL formatting, and app themes work together in this repo, and how to add/change them without breaking ThemeSync, persistence, or tests.

## When to Use

- Changing editor font/options, Monaco theme, theme selector, preferences dialog, or SQL formatting/completion.
- Adding a new app theme or fixing theme mismatch between UI and editor.

## Required Context

- [`../project/ui-architecture.md`](../../project/ui-architecture.md), [`../project/state-management.md`](../../project/state-management.md), [`../project/tech-stack.md`](../../project/tech-stack.md).
- `components/sql-editor/editor.tsx`, `components/theme-sync.tsx`, `components/settings/settings-dialog.tsx`, `components/layout/top-navbar.tsx`, `constants/themes.ts`, `stores/preferences-store.ts`, `lib/sql-formatter.ts`, `components/connections/connection-dialog.tsx` (unrelated warning).

## Project Architecture

`usePreferencesStore` (key `datagrip-preferences`) holds `theme` (default `"dark"`), font sizes, editor options (`editorFontSize` 13, `editorFontFamily` JetBrains Mono stack, `tabSize` 4, `wordWrap: "off"`, `minimap: false`, `lineNumbers: "on"`, `mouseWheelZoom: true`), `queryTimeoutMs` 15000, and partly unwired options. `ThemeSync` applies `theme` CSS variables + `dark` class to `html`; `next-themes` provider is only a wrapper. `constants/themes.ts` defines `APP_THEMES` for 10 `AppTheme`s with `cssVars` and `monaco` tokens plus `THEME_LIST`. Monaco is dynamically imported (`ssr: false`) in `components/sql-editor/editor.tsx`, configured from preferences and `APP_THEMES[theme].monaco`; SQL keyword + catalog table/column completion is registered; commands Ctrl+Enter (run selection/statement), Ctrl+Shift+Enter (run all), Ctrl+Alt+L (format via `lib/sql-formatter.ts` dialect map), Ctrl+S (save active tab local). Settings dialog has Appearance/Editor/Database/Workspace/General; theme selector also in navbar/command palette. Font sizes clamp/step via `FONT_SIZE_OPTIONS`.

## Step-by-Step Workflow

1. Read preferences store defaults/setters and relevant UI (`settings-dialog.tsx`, `top-navbar.tsx`, `theme-sync.tsx`, `editor.tsx`).
2. For option changes: add/update preference field + default + setter clamp, Settings control, consumer wiring (Monaco option or CSS var/UI usage), and persistence compatibility (migrate merge handles missing fields via defaults).
3. For themes: extend `AppTheme`, add complete `APP_THEMES` entry (all `cssVars` + `monaco` tokens, correct `isDark`/label), verify selector uses `THEME_LIST`, `ThemeSync` and Monaco read it. Choose distinct dark/light `monaco.base` (`vs-dark`/`vs`).
4. For shortcuts/completion/formatting changes: update `editor.tsx` commands/completion and `lib/sql-formatter.ts` dialect mapping; document shortcut table in instructions/skills/docs.
5. Do not wire unwired checkboxes silently; if wiring `compactMode`/`autoIntrospection`/etc., implement actual consumers + tests and update `known-gaps.md`.
6. Verify tests: preferences store behavior in `tests/database-ide.test.ts`; preserve E2E selectors ("Select Theme", "Dracula", "Increase Editor Font Size", "14px"). Run typecheck/lint; unit tests; E2E if built app/PG fixture available.

## Implementation Rules

- Keep `ThemeSync` and Monaco in sync; don't rely on `next-themes` alone for app theme.
- Keep preference field names/defaults/persistence key; if persisted fields change, handle migrate safely (preferences migrate merges defaults).
- Maintain font clamp ranges (`editorFontSize` 10–24, UI/explorer/grid 10–20) and `FONT_SIZE_OPTIONS` stepping.
- Monaco must stay dynamic with `ssr: false`; do not import it statically at module top level in a server-reachable component.
- Use existing UI primitives/select controls; don't add external theme/editor packages.

## Security Considerations

- Theme/preference changes must not store secrets or expose session/cookie data; localStorage contains preferences only.
- Do not add external font/script URLs without review; current fonts use `next/font/google` locally handled.
- Ensure custom DDL/SQL rendering remains text (no `dangerouslySetInnerHTML`); theme changes shouldn't introduce raw HTML injection.
- Preserve shortcut behavior that could trigger queries: Monaco Ctrl+Enter runs SQL only on user action; EXPLAIN ANALYZE confirmation remains.

## Testing Requirements

- Unit: preferences store tests (existing theme/font size test in `tests/database-ide.test.ts`); add for new preferences behavior.
- Typecheck/lint required; assert persisted preference updates work.
- E2E when UI selectors/models change: preserve "Select Theme"/"Dracula"/"Increase Editor Font Size"/`14px` expectations or update intentionally with docs.
- Record statuses honestly (`BLOCKED`/`NOT RUN` if prerequisites missing).

## Common Mistakes

- Adding a theme to `AppTheme` without full `cssVars`/`monaco` fields.
- Only styling CSS vars and forgetting Monaco theme tokens (or vice versa).
- Persisting editor results/secrets via new preference fields.
- Breaking Monaco dynamic import/SSR split or shortcut table.
- Making unwired settings appear functional in docs without runtime consumption.
- Changing tests/labels blindly without updating docs/instructions.

## Completion Checklist

- [ ] Preference defaults/setters/clamps and persistence migrations consistent.
- [ ] CSS theme + Monaco tokens synced; selector lists all themes.
- [ ] Editor options/completion/formatting/shortcuts preserved or documented.
- [ ] Tests/docs updated; checks run and statuses recorded honestly.

## Related Instructions

- [`../instructions/ui-components-and-themes.md`](../../instructions/ui-components-and-themes.md)
- [`../instructions/state-and-persistence.md`](../../instructions/state-and-persistence.md)
- [`../instructions/sql-editor-and-results.md`](../../instructions/sql-editor-and-results.md)
- [`../project/ui-architecture.md`](../../project/ui-architecture.md)
