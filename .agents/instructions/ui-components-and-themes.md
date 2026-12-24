# UI Components and Themes

Reference: [`../project/ui-architecture.md`](../project/ui-architecture.md), [`../standards/ui-ux-and-accessibility.md`](../standards/ui-ux-and-accessibility.md), skill [`../skills/customize-editor-and-themes/SKILL.md`](../skills/customize-editor-and-themes/SKILL.md).

## Component Rules

- Built with React 19 function components, `"use client"` for interactive code, TypeScript strict.
- Reuse `components/ui/*` shadcn/base-mira components (`@base-ui/react` primitives). Do not add another component library or icon library.
- Icons: `lucide-react` for feature/app UI; `@tabler/icons-react` appears only in generated UI primitives. Check existing imports before adding.
- Class merging via `cn` from `@/lib/utils` (re-export of `cn` package). Styling via Tailwind v4 utility classes; IDE tokens (`bg-ide-surface`, `bg-ide-panel`, `border-ide-border`, `text-ide-accent`, etc.) come from theme CSS variables in `constants/themes.ts` / `globals.css`.
- Toasts via `sonner`; tooltips via `components/ui/tooltip` (Base UI `TooltipTrigger render={<button .../>}` pattern). Follow the existing composition pattern rather than raw markup differences.
- Dialog/context menu components and global dialog mounting live in `AppShell`; open state is in `workspace-store`.
- Icon-only buttons need `aria-label` and/or tooltip; preserve existing labels/ids used in tests (see [`testing.md`](./testing.md) and `tests/e2e/datagrip.spec.ts`).
- `react-hook-form`/`@hookform/resolvers` is used only in `connection-dialog.tsx`; don't introduce it elsewhere unnecessarily. TanStack Query `useQuery` is used only in `manage-databases-dialog.tsx` and `explorer-dialogs.tsx`.
- `@tanstack/react-table/legacy` is used in `data-grid.tsx`; keep legacy imports unless deliberately migrating with tests.
- `@monaco-editor/react` stays dynamically imported with `ssr: false`.

## Theming

- Themes live in `constants/themes.ts`: `AppTheme` union of 10 ids (`dark`, `light`, `dracula`, `nord`, `one-dark`, `github-dark`, `github-light`, `monokai`, `solarized-dark`, `solarized-light`), each `ThemeDefinition` with `id`, `label`, `isDark`, `cssVars` (background, foreground, card, popover, muted, mutedForeground, border, ideSurface, idePanel, ideHover, ideSelection, ideBorder, ideAccent), and `monaco` (base `vs-dark|vs`, background, foreground, lineHighlight, selection, lineNumber, keyword, string, number, comment, type). `THEME_LIST` derives the selectable list.
- `components/theme-sync.tsx` applies `usePreferencesStore` theme to CSS variables and `html` dark class. `usePreferencesStore.theme` default is `"dark"`. `next-themes` is only the provider layer in `layout.tsx` and sonner theme; app theme selection is preferences-driven.
- Monaco uses `APP_THEMES[prefs.theme].monaco` in `editor.tsx`.
- Adding a theme: extend `AppTheme`, add complete `APP_THEMES` entry, verify selector (`top-navbar`, `settings-dialog`) uses `THEME_LIST`, ensure `ThemeSync` and Monaco pick it up, add test/doc updates.
- Status bar displays current theme label; tests expect "Dracula" after selection.

## Accessibility and Testability

- Preserve `aria-label`s and titles: e.g., explorer toolbar `aria-label="Manage Databases"`, font size buttons tooltips/titles "Increase Editor Font Size"/"Decrease Editor Font Size"/"Reset Editor Font Size", theme picker title "Select Theme".
- Keep visible test text stable where possible: "No database connections", "Add Data Source", "New Data Source Connection", "Connect & Discover", "Manage Databases", "Apply", `14px`, "Dracula". If labels must change intentionally, update tests/docs in the same task.
- Keyboard shortcuts are registered in `AppShell`: Ctrl+Shift+P (palette), Ctrl+Shift+A (Search Everywhere), Ctrl+N (new console), Ctrl+E (toggle Files tool), Ctrl+S (save active tab), plus Monaco commands (Ctrl+Enter, Ctrl+Shift+Enter, Ctrl+Alt+L, Ctrl+S). Avoid add/remove without updating shortcut docs/skills and handling input focus appropriately.

## Related

- [`database-explorer-and-dialogs.md`](./database-explorer-and-dialogs.md)
- [`../skills/customize-editor-and-themes/SKILL.md`](../skills/customize-editor-and-themes/SKILL.md)
- [`../skills/navigate-ide-shortcuts/SKILL.md`](../skills/navigate-ide-shortcuts/SKILL.md)
- [`../project/ui-architecture.md`](../project/ui-architecture.md)
