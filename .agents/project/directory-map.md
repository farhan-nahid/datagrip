# Directory Map

Exclude `node_modules/`, `.next/`, and test-results artifacts. Paths are relative to the repository root.

```text
.
├── AGENTS.md                      # Next.js auto-generated reminders (preserved)
├── CLAUDE.md                      # "@AGENTS.md"
├── README.md                      # Generic Next.js/shadcn template (not app docs)
├── PHASE_8_E2E_REPORT.md          # Historical E2E evidence
├── PHASE_8_INTEGRATION_REPORT.md  # Historical integration evidence
├── PHASE_8_PERFORMANCE_REPORT.md  # Historical performance evidence
├── PHASE_8_SECURITY_REPORT.md     # Historical security evidence
├── docker-compose.test.yml        # Postgres 18 / MySQL 8.4 / MariaDB 11 test services
├── package.json / bun.lock
├── next.config.ts                 # Empty NextConfig
├── tsconfig.json                  # Strict TS, @/* alias
├── eslint.config.mjs
├── .prettierrc / .prettierignore
├── postcss.config.mjs
├── components.json                # shadcn base-mira configuration
├── playwright.config.ts           # E2E: baseURL 127.0.0.1:3000, hardcoded bun command
├── vitest.config.ts               # jsdom, globals, alias @, excludes tests/e2e/**
├── app/
│   ├── layout.tsx                 # Fonts, providers, Toaster
│   ├── page.tsx                   # Renders AppShell
│   ├── globals.css                # Tailwind v4, shadcn import, IDE CSS variables
│   └── api/db/
│       ├── connections/route.ts   # POST test/connect/disconnect; DELETE remove
│       ├── discover/route.ts      # POST metadata/DDL discovery
│       ├── objects/route.ts       # POST create/rename/drop/truncate
│       ├── query/route.ts         # POST execute SQL
│       ├── query/cancel/route.ts  # POST cancel active query
│       ├── transaction/route.ts   # POST begin/commit/rollback
│       └── grid-edit/route.ts     # POST batch table insert/update/delete
├── components/
│   ├── command-palette/command-palette.tsx          # cmdk palette + object search
│   ├── connections/connection-dialog.tsx            # Data source form/test/connect
│   ├── database-explorer/
│   │   ├── explorer.tsx                             # Tree, lazy loading, filter
│   │   ├── context-menu/database-context-menu.tsx   # Node-specific context menu
│   │   └── dialogs/
│   │       ├── drop-database-dialog.tsx             # Typed-name drop confirmation
│   │       ├── explorer-dialogs.tsx                 # Properties/create/rename/confirm
│   │       ├── import-data-dialog.tsx               # CSV/JSON import preview/insert
│   │       ├── manage-databases-dialog.tsx          # Database visibility selector
│   │       ├── reconnect-password-dialog.tsx        # Post-reload password prompt
│   │       ├── schema-tools-dialog.tsx              # ER cards + schema compare
│   │       └── table-designer-dialog.tsx            # CREATE TABLE generator/executor
│   ├── layout/
│   │   ├── app-shell.tsx          # Panel layout, global shortcuts, dialog mount
│   │   ├── status-bar.tsx         # Breadcrumbs, execution status, cursor, theme
│   │   ├── tool-window-rail.tsx   # Left/right tool rail buttons
│   │   └── top-navbar.tsx         # Menus, connection/schema selectors, run/tx/theme
│   ├── query-provider.tsx         # TanStack QueryClientProvider
│   ├── theme-provider.tsx         # next-themes provider
│   ├── theme-sync.tsx             # Preferences -> CSS vars + dark class
│   ├── results/
│   │   ├── data-grid.tsx          # Legacy TanStack table, edits, export, copy
│   │   ├── explain-plan-view.tsx  # Plan tree + node property sidebar
│   │   └── results-panel.tsx      # Results/Output/Services/Plan/Messages tabs
│   ├── settings/settings-dialog.tsx
│   ├── shared/{db-icon,ddl-dialog}.tsx
│   ├── sql-editor/{editor,editor-tabs,editor-toolbar}.tsx
│   ├── tool-windows/right-tool-panel.tsx
│   └── ui/*                       # shadcn/base-ui primitives (~15 files)
├── constants/
│   ├── themes.ts                  # 10 themes with CSS + Monaco tokens
│   └── mock-database.ts           # DEFAULT_CONSOLE_SQL + INITIAL_TABS
├── hooks/.gitkeep                 # No custom hooks currently
├── lib/
│   ├── database/
│   │   ├── adapters/database-adapter.ts            # Interface, DTOs, quote helpers
│   │   ├── adapters/postgres-adapter.ts            # PostgreSQL implementation
│   │   ├── adapters/mysql-adapter.ts               # MySQL/MariaDB implementation
│   │   ├── api-security.ts                         # Zod, CSRF, session, host policy, redaction
│   │   ├── connection-manager.ts                   # Configs, pools, adapter factory
│   │   ├── execution-manager.ts                    # Queries, cancel, transactions
│   │   └── explain-parser.ts                       # PG/MySQL EXPLAIN JSON parser
│   ├── export.ts                  # CSV/JSON/TSV/XLS HTML + download helper
│   ├── sql-formatter.ts           # sql-formatter engine dialect wrapper
│   └── utils.ts                   # re-export cn from "cn"
├── stores/
│   ├── connection-store.ts        # Connections, lazy metadata, DDL actions
│   ├── editor-store.ts            # Tabs, query run/cancel, transactions, logs/history
│   ├── explorer-store.ts          # Expanded nodes, selection, search, synced time
│   ├── preferences-store.ts       # Theme/font/editor/database/workspace prefs
│   └── workspace-store.ts         # Panels, dialogs, layout sizes
├── types/database.ts              # Domain types and metadata interfaces
├── tests/
│   ├── database-ide.test.ts       # Unit tests (9 tests)
│   ├── integration/db-integration.test.ts  # Real DB integration (10 tests)
│   └── e2e/datagrip.spec.ts       # Playwright happy-path workflow
└── public/.gitkeep
```

## File Ownership Notes

- `components/ui/*` are generated primitives; prefer composing them over modifying unless behavior is wrong across the app.
- `lib/database/api-security.ts` and `lib/database/adapters/database-adapter.ts` are shared by every route/adapter; changes there have broad impact.
- `stores/connection-store.ts` is the largest store (1069 lines) and central to explorer, editor, grid, and dialogs.
- `components/database-explorer/context-menu/database-context-menu.tsx` (931 lines) contains all node-type menu branches; many items are placeholders/toasts or open generated SQL in a console.
- `components/results/data-grid.tsx` (733 lines) combines TanStack legacy table state, inline editing, SQL preview, and export.
- `PHASE_8_*` reports are historical evidence; do not treat them as tests you ran in the current session.
