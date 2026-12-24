# Tech Stack (Verified from `package.json` and Source)

Versions below are declared ranges from `package.json`; lockfile is `bun.lock`. Use the installed packages rather than upgrading or replacing them without an explicit task.

## Core Framework and Language

| Package | Declared version | How it is actually used |
| --- | --- | --- |
| `next` | `16.5.1` | App Router, route handlers in `app/api/db/**/route.ts`, `next/font/google`, dynamic import. Root `AGENTS.md` warns this version differs from older training data; consult `node_modules/next/dist/docs/`. |
| `react` / `react-dom` | `19.3.1` | Client components, hooks, React Compiler warnings visible in ESLint. |
| `typescript` | `^5` | Strict mode, `noEmit`, `moduleResolution: "bundler"`, path alias `@/* -> ./*`. |
| `@types/node` | `^20` | Present for Node route handlers, though local Node may be newer. |

## UI and Styling

| Package | Declared version | Actual usage |
| --- | --- | --- |
| `tailwindcss` | `^4` | CSS-first import in `app/globals.css`; `@theme inline` tokens; no tailwind config file. |
| `@tailwindcss/postcss` | `^4` | PostCSS plugin in `postcss.config.mjs`. |
| `shadcn` | `^4.24.1` | `components.json` style `base-mira`, RSC true, TSX true, icon library `tabler`. |
| `@base-ui/react` | `^1.10.0` | Primitives behind `components/ui/*` (dialogs, menus, tooltip, select, switch, checkbox, context-menu, scroll-area, popover, tabs, etc.). |
| `lucide-react` | `^1.96.0` | Main application icon set across feature components. |
| `@tabler/icons-react` | `^3.61.0` | Used by generated shadcn primitives (`dialog`, `context-menu`, `dropdown-menu`, `select`, `checkbox`, `sonner`). |
| `class-variance-authority` | `^0.7.1` | Variant styling in UI primitives. |
| `cn` | `^0.5.2` | `lib/utils.ts` re-exports `cn` from `cn`; do not assume `clsx`/`tailwind-merge` source. |
| `tw-animate-css` | `^1.5.0` | Imported in `globals.css`. |
| `sonner` | `^2.0.8` | Toast provider in layout; `toast.success/info/error` across components. |
| `next-themes` | `^0.4.6` | Provider wrapper only (`theme-provider.tsx`); actual theme sync in `theme-sync.tsx`. |

## Client State and Data

| Package | Declared version | Actual usage |
| --- | --- | --- |
| `zustand` | `^5.1.1` | Five persisted stores. `createJSONStorage(() => localStorage)` with version/migrate/partialize. |
| `@tanstack/react-query` | `^5.108.9` | Client provider (`staleTime: 30_000`, no window-focus refetch). Only `useQuery` in `manage-databases-dialog.tsx` and `explorer-dialogs.tsx`. |
| `react-resizable-panels` | `^4.28.0` | `Group`, `Panel`, `Separator` in `app-shell.tsx`. |
| `zod` | `^4.6.7` | Request schemas in routes (`api-security.ts`, cancel, transaction, grid-edit) and connection dialog form schema. |
| `react-hook-form` | `^7.94.0` | Only `components/connections/connection-dialog.tsx`. |
| `@hookform/resolvers` | `^7.0.27` | Only `zodResolver` in `connection-dialog.tsx`. |

## Editor, Table, and Utilities

| Package | Declared version | Actual usage |
| --- | --- | --- |
| `@monaco-editor/react` | `^4.7.0` | Dynamic client-only SQL editor in `components/sql-editor/editor.tsx`. |
| `@tanstack/react-table` | `^9.3.7` | Imported as `@tanstack/react-table/legacy` in `data-grid.tsx` (`useLegacyTable`, `LegacyColumnDef`). Do not assume v9 modern API is in use. |
| `sql-formatter` | `^15.10.1` | `lib/sql-formatter.ts` maps `DatabaseEngine` to formatter dialects; falls back to original SQL on format errors. |
| `cmdk` | `^1.1.1` | Command palette / Search Everywhere (`components/command-palette/command-palette.tsx`). |

## Database Drivers

| Package | Declared version | Actual usage |
| --- | --- | --- |
| `pg` | `^8.23.1` | `Pool` in `connection-manager.ts`; `PoolClient` in execution manager; PostgreSQL adapter queries. |
| `mysql2` | `^3.27.0` | `mysql2/promise` pool for MySQL and MariaDB; `PoolConnection` for transactions. No `multipleStatements` option is enabled. |

## Testing and Tooling

| Package/tool | Declared version | Actual usage |
| --- | --- | --- |
| `vitest` | `^5.1.2` | `npm test` -> `vitest run`; config in `vitest.config.ts` (jsdom, globals true, excludes `tests/e2e/**`, timeout 30s). |
| `jsdom` | `^31.3.0` | Vitest DOM environment. |
| `@testing-library/react` | `^16.3.3` | Installed; no current test file imports it. |
| `@playwright/test` | `^1.66.1` | E2E spec `tests/e2e/datagrip.spec.ts`; config in `playwright.config.ts`. |
| `eslint` | `^10` | Flat config `eslint.config.mjs` using `eslint-config-next/core-web-vitals` and `/typescript`. |
| `prettier` | `^3.10.3` | `.prettierrc`: no semicolons, double quotes, width 80, tailwind plugin, stylesheet `app/globals.css`, functions `cn`/`cva`. |
| `prettier-plugin-tailwindcss` | `^0.8.1` | Prettier plugin. |
| Docker / Docker Compose | external, not in package.json | `docker-compose.test.yml` provides Postgres 18, MySQL 8.4, MariaDB 11 integration fixtures. |

## Key Config Files

- `tsconfig.json` (`@/*` alias, strict, noEmit, Next plugin)
- `next.config.ts` (currently empty `NextConfig`)
- `eslint.config.mjs`, `.prettierrc`, `.prettierignore`
- `postcss.config.mjs`, `app/globals.css`
- `components.json` (shadcn `base-mira`, zinc base color, CSS variables, tabler icons)
- `vitest.config.ts`, `playwright.config.ts`
- `docker-compose.test.yml`

## What Is Not Present

- No Docker SDK/dependency in `package.json`.
- No database migration tool, ORM, Prisma, Drizzle, or Kysely.
- No `dockerd` or CLI script for test infrastructure.
- No dedicated integration npm script; Vitest runs both unit and integration files by default (`tests/e2e/**` only is excluded).
- No `packageManager` field in `package.json`; lockfile is Bun (`bun.lock`), while Playwright's server command hardcodes `/home/farhan/.bun/bin/bun`.
