# Architecture

## End-to-End Flow

```text
Browser (Next.js App Router, client-first UI)
  app/layout.tsx
    ThemeProvider (next-themes) -> QueryProvider (@tanstack/react-query)
      -> TooltipProvider -> {children} + Toaster (sonner)
  app/page.tsx -> <AppShell />  (client component)
    TopNavbar / LeftToolRail / RightToolRail / StatusBar
    DatabaseExplorer (left panel)
    SqlEditorWorkspace (editor tabs + toolbar + Monaco)
    ResultsPanel (Results/Output/Services/Query Plan/Messages)
    RightToolPanel (Structure/History/Files/TODO/Terminal)
    Global dialogs (Connection, DDL, Explorer dialogs, Settings, Manage DBs,
      Drop DB, Reconnect, Table Designer, Import, Schema Tools)
    ThemeSync
        |
        | fetch("/api/db/...") with JSON bodies (same-origin; session cookie)
        v
Next.js Route Handlers (app/api/db/*/route.ts)
  lib/database/api-security.ts
    verifyCsrfOrigin, getOrCreateSessionId, parseJsonWithLimit,
    Zod schemas, validateHostPolicy, sanitizeDbError
  lib/database/connection-manager.ts
    session-owned configs in globalThis.__datagripDbStore
    pooled pg / mysql2 clients keyed by connectionId + database
    getAdapterForConfig(engine)
  lib/database/execution-manager.ts
    session-owned active queries and transactions in globalThis.__datagripExecStore
    executeManagedQuery, cancelActiveQuery, begin/commit/rollbackManagedTransaction
  Adapters
    PostgresAdapter (lib/database/adapters/postgres-adapter.ts)
    MysqlAdapter   (lib/database/adapters/mysql-adapter.ts)
        |
        v
PostgreSQL (pg) or MySQL/MariaDB (mysql2/promise)
```

## Frontend Architecture

### Composition root

- `app/layout.tsx` sets Inter (`--font-sans`) and JetBrains Mono (`--font-mono`), forces `dark` class, wraps providers, and renders global `Toaster`.
- `components/theme-provider.tsx` is a thin `next-themes` wrapper (`attribute="class"`, default dark, system disabled). It only supports shadcn primitives; real app theming is handled by `components/theme-sync.tsx` reading `usePreferencesStore`.
- `components/query-provider.tsx` creates a `QueryClient` with `staleTime: 30_000` and `refetchOnWindowFocus: false`.
- `app/page.tsx` renders `components/layout/app-shell.tsx`. `AppShell` registers global keyboard shortcuts and hosts panels and dialogs. Panel layout uses `react-resizable-panels` (`Group`, `Panel`, `Separator`) and persists percentages to `useWorkspaceStore`. `app-shell` passes computed `defaultLayout` and only persists `onLayoutChanged` when `meta.isUserInteraction`, avoiding initial-mount callbacks overwriting restored workspace values.

### State boundaries

- **Zustand stores** are the primary client state layer (`stores/connection-store.ts`, `editor-store.ts`, `explorer-store.ts`, `preferences-store.ts`, `workspace-store.ts`). Each uses `persist` with localStorage except runtime-only fields excluded by `partialize`.
- **TanStack Query** is used for two server-data reads: `ManageDatabasesDialog` (`["manage-databases", connId, includeTemplates]`) and `ExplorerDialogs` properties (`["object-properties", connectionId, object]`). Most other fetches are imperative `fetch` calls inside store actions or components.
- **Server component / client component split**: layout has providers; virtually all interactive UI files start with `"use client"`. Route handlers are server-only Node runtime code using `next/headers` cookies and `pg`/`mysql2`.

### UI component layers

- `components/ui/*`: shadcn `base-mira` primitives built on `@base-ui/react` (dialog, dropdown, select, context menu, tooltip, checkbox, switch, scroll-area, tabs, badge, input, button, alert-dialog, popover, separator, sonner).
- Feature components: `components/connections`, `components/database-explorer`, `components/sql-editor`, `components/results`, `components/layout`, `components/settings`, `components/command-palette`, `components/tool-windows`, `components/shared`.
- `constants/themes.ts` defines 10 themes with CSS vars and Monaco tokens. `constants/mock-database.ts` defines `DEFAULT_CONSOLE_SQL` and `INITIAL_TABS` (one starter console).

## Backend Architecture

### API routes (all under `app/api/db`)

- `connections/route.ts`: `POST` (test/connect/disconnect) and `DELETE?id=` for removing a live server config.
- `discover/route.ts`: `POST` with `action` in `databases | schemas | schemaObjects | columns | properties | ddl`.
- `objects/route.ts`: `POST` with `operation` in `create | rename | drop | truncate` for database/schema/table/view/column.
- `query/route.ts`: `POST` for SQL execution, optional `executionId`, `transactionId`, `timeoutMs`.
- `query/cancel/route.ts`: `POST` with `executionId`.
- `transaction/route.ts`: `POST` discriminated union `begin | commit | rollback`.
- `grid-edit/route.ts`: `POST` atomic batch of `insert | update | delete` with composite-PK validation, explicit invalid-column rejection, value coercion, `expectedValues` stale detection (409), and per-op affected-row results.

### Security gate

Every route calls `verifyCsrfOrigin(request)` (strict same-origin `Origin`/`Host`, required `Origin` on mutations, `Sec-Fetch-Site` check) and `getOrCreateSessionId()` (validated cookie pattern) before reading body via `parseJsonWithLimit` (2 MB UTF-8 cap) and parsing with Zod. `assertSupportedDeploymentTopology()` fails closed if `DATAGRIP_DEPLOYMENT_MODE` requests multi-instance. Error responses are always sanitized with `sanitizeDbError` and mapped by `getApiErrorStatus` (503 topology, 403 unauthorized, 409 stale, 404 not active/not found, otherwise 400); `DELETE /api/db/connections` returns 403 on error. Host resolution/validation and pinning happen before adapters/connections use a host. Grid-edit validates/builds all operations before opening its transaction and supports expected-value stale detection (409) with atomic rollback.

### Connection lifecycle

- `registerConnectionConfig(config, sessionId)` stores the merged `ServerConnectionConfig` in the `globalThis.__datagripDbStore.configs` map. The key is `config.id` only; session ownership is stored alongside and checked by `getConnectionConfig(id, sessionId)`.
- Pools are cached per `${connectionId}::${database}` for PostgreSQL and `${connectionId}::${database ?? "__root__"}` for MySQL. Pools are closed on connection removal (`removeConnectionConfig`) and per-database close on PostgreSQL `DROP DATABASE`.
- `resolveConfigWithUrl` in the connections route fills engine/host/port/database/username/password from `connectionUrl` when explicit fields are missing; explicit values win. Password fallback uses previously registered config if the new password is blank.
- The connections route resolves/validates the host via `resolveAndValidateHost` and stores pinned `resolvedAddress`/`resolvedFamily`; connection-manager pools connect to the pinned address (preserving TLS SNI). Private/loopback hosts require explicit `ALLOWED_DB_HOSTS`; cloud metadata endpoints are always blocked; production public hosts require allowlist unless `ALLOW_ANY_DB_HOST=true`.
- Connected configs vanish on server restart because storage is in-memory `globalThis` maps. This also means multi-process deployments do not share state; the supported topology is single-instance (`DATAGRIP_DEPLOYMENT_MODE` fails closed otherwise).

### Execution and transactions

- `executeManagedQuery` non-transaction path acquires a pool client/connection, records backend PID/thread ID, captures original timeout/schema settings, applies request timeout (PostgreSQL `statement_timeout` restored per client; MySQL `max_execution_time` ms; MariaDB `max_statement_time` seconds), applies schema (`search_path` on PostgreSQL), executes, and restores settings/releases in `finally`. Connection-loss errors destroy the client/connection rather than returning it to the pool.
- In a transaction path, it validates `transactionId` ownership and runs on the pinned `PoolClient`/`PoolConnection` (`runOnPinnedTransaction`). PostgreSQL uses transaction-local per-statement timeout from captured base timeout; MySQL/MariaDB set/restore timeout per statement. Activity resets the idle timer.
- Cancellation looks up `activeQueries` by `executionId`, checks session ownership, marks `cancelled`/`cancelRequested`, then executes `SELECT pg_cancel_backend($1)` or `KILL QUERY ?` and reports accepted/failed results truthfully. Explicit user cancellation maps to `"Query cancelled by user."`; PG statement timeout (same SQLSTATE 57014) remains a timeout error.
- Transactions are pinned connections; `beginManagedTransaction` captures PG schema/timeout state, registers an unref'ed 10-minute idle cleanup timer that rolls back (reset on activity), and stores the transaction under `tx-<uuid>`. Commit/rollback validate `sessionId` and release the client/connection. PostgreSQL abort-turned-`ROLLBACK` on `COMMIT` is detected and reported as failure; disconnect rolls back all session transactions; connection loss destroys the transaction.

## Data Flow Examples

### Query execution from editor

1. User presses Ctrl+Enter in Monaco: `executeSelectionOrAll()` sends selection text or full model to `editor-store.runQuery`.
2. No active connection → warning message in Messages tab; no API call.
3. Explain modes wrap SQL (`EXPLAIN (FORMAT JSON)` or `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` for PG; `EXPLAIN FORMAT=JSON` or `EXPLAIN ANALYZE` for MySQL/MariaDB) only when SQL does not already start with `EXPLAIN`.
4. Manual mode starts a transaction if none active; `fetch("/api/db/query", { body: { connectionId, database, schema, sql, executionId, transactionId?, timeoutMs } })` with an `AbortController`.
   - DataGrid stores full result in memory, renders 50-row client pages; editor store partializer strips `lastResult` from localStorage. Large results are still fully materialized/transferred (see known gaps).
5. Route validates, looks up session-owned config, calls `executeManagedQuery`.
6. Store builds `QueryResult`, infers `schema` from a simple `FROM` regex (or uses tab schema), attaches result/plan to tab, appends Output log and History item.
7. `DataGrid` renders active result and can stage edits; Apply calls `/api/db/grid-edit` then re-runs `result.query`.

### Connect from dialog

1. `ConnectionDialog` sends POST `/api/db/connections` `{action:"connect", config}` (or `test`).
2. Route resolves URL merge, resolves/validates host policy via DNS and pins the validated address, gets adapter, runs `testConnection()`, registers config under session cookie, returns version/latency/initialDatabase.
3. `useConnectionStore.connectLiveServer` marks connection `connected`, `isLive: true`, `requiresPassword: false`, selected database `[initial]`, and updates active connection/database/schema.
4. localStorage persistence strips password, sets status `disconnected`, `requiresPassword: Boolean(c.isLive)` on save.

## Invariants to Preserve

- All server-side DB access goes through `connection-manager` and session checks; do not create ad-hoc pools in routes.
- Identifier quoting uses `quotePgIdent`/`quoteMysqlIdent`; values use `pg` placeholders or `mysql2` `?` parameters.
- Engine-specific behavior must remain explicitly branched; do not assume MariaDB === MySQL in timeout or feature claims.
- Client stores must not persist passwords, tokens, or full result payloads.
- Existing route response conventions (`{ ok: true, ... }` / `{ ok: false, error }`) and sanitized errors should remain stable unless the task explicitly includes client updates.
