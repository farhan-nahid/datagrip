# AGENTS.md — DataGrip IDE Repository Rules

This file is the canonical agent entry point for the repository. It describes how to work in this codebase without relying on generic assumptions about Next.js, database clients, or DataGrip-like IDEs.

## Precedence

When instructions conflict, apply this order, highest first:

1. **The user's explicit requirements in the current task**, including scope, files to touch, and stopping conditions.
2. **The repository's actual architecture and implementation**, as verified from checked-in source and configuration.
3. **This `.agents/AGENTS.md` file** and the linked `.agents/` knowledge base.
4. **Task-specific `.agents/instructions/` and `.agents/skills/` documents**.
5. **General conventions, model knowledge, or upstream documentation**.

If a lower-priority source conflicts with a higher-priority one, stop and report the conflict rather than silently choosing. The root [`../AGENTS.md`](../AGENTS.md) contains auto-generated Next.js agent reminders; those remain in force for Next.js-specific changes and are not superseded by this file. The root [`../CLAUDE.md`](../CLAUDE.md) simply imports the root `AGENTS.md`.

## Mandatory Pre-Reading

Before modifying behavior, read the project documents that cover the area:

- Always: [`project/overview.md`](./project/overview.md), [`project/architecture.md`](./project/architecture.md), [`project/directory-map.md`](./project/directory-map.md), [`project/known-gaps.md`](./project/known-gaps.md).
- Database/API work: [`project/database-layer.md`](./project/database-layer.md), [`project/api-contracts.md`](./project/api-contracts.md), [`project/database-safety.md`](./project/database-safety.md), [`instructions/database-safety.md`](./instructions/database-safety.md).
- UI work: [`project/ui-architecture.md`](./project/ui-architecture.md), [`instructions/ui-components-and-themes.md`](./instructions/ui-components-and-themes.md).
- State work: [`project/state-management.md`](./project/state-management.md), [`instructions/state-and-persistence.md`](./instructions/state-and-persistence.md).
- Testing or verification: [`project/testing-strategy.md`](./project/testing-strategy.md), [`instructions/testing.md`](./instructions/testing.md), [`standards/testing-evidence.md`](./standards/testing-evidence.md).
- Next.js changes: read the relevant guide under `node_modules/next/dist/docs/` because this repository uses Next.js 16, whose APIs differ from older training data. Also inspect the root `AGENTS.md` reminder blocks.

## Repository Invariants

### Source accuracy

- Do not invent features, dependencies, commands, ports, table columns, or API routes. If a behavior is not in source or verified output, mark it as a gap or unverified rather than asserting it.
- The only live backend adapters are PostgreSQL and MySQL/MariaDB. The UI exposes `sqlite`, `mssql`, and `mongodb` engine options, but `getAdapterForConfig()` throws for them and the connection dialog falls back to local metadata via `addConnection()`/`updateConnection()`. Preserve or clearly fix that distinction; never document those engines as implemented.
- MySQL and MariaDB share `MysqlAdapter` and `mysql2`, but some features differ by `config.engine` (for example, session timeout is set only for `config.engine === "mysql"` in `execution-manager.ts`). Do not assume generic MySQL behavior covers MariaDB.
- TanStack Query is configured in `components/query-provider.tsx`, but only `manage-databases-dialog.tsx` and `explorer-dialogs.tsx` use `useQuery`; most data access uses direct `fetch()` plus Zustand. Do not describe the app as fully query-cached.
- SQLite/MSSQL/MongoDB, full ER graph layout, complete MySQL DDL parity, and unexecuted Phase 8 checks are not complete. See [`project/known-gaps.md`](./project/known-gaps.md).

### Database and security safety

- Never run silent destructive SQL. `DROP`, `TRUNCATE`, `DELETE`, `UPDATE` without a `WHERE` clause, and `ALTER ... DROP` require explicit user intent and existing UI confirmation patterns.
- Never concatenate untrusted values into SQL. Use parameterized queries (`$1...` for PostgreSQL, `?` for MySQL/MariaDB) for cell values and validate/quoted identifiers with `quotePgIdent` or `quoteMysqlIdent`.
- Preserve transaction boundaries. Grid edits, multi-operation imports, and explicit transactions must stay transactional or roll back on error. Do not release pinned clients/connections while a transaction is active.
- Preserve session ownership checks. Server connection configs, active queries, and managed transactions are scoped to the `datagrip_session` cookie value. Never bypass `getConnectionConfig(id, sessionId)`, `cancelActiveQuery(executionId, sessionId)`, or transaction `sessionId` checks.
- Never leak credentials or connection secrets in errors, logs, docs, or browser storage. Passwords are stripped from persisted connections, but `connectionUrl` is persisted as entered; do not add new storage of secrets and do not paste real credentials into documentation. Use `sanitizeDbError()` for API error responses.
- Respect CSRF origin validation (`verifyCsrfOrigin`), the 2 MB body limit (`parseJsonWithLimit`), Zod request validation, and the host policy (`validateHostPolicy`, `resolveAndValidateHost`). Note that `validateHostPolicy` performs synchronous checks on literals/metadata while `resolveAndValidateHost` resolves DNS and pins one validated IP address; cloud metadata endpoints are always blocked.
- Confirm before cancellation-sensitive changes: `stopExecution()` aborts the fetch and calls `/api/db/query/cancel`; preserve the `executionId` tracking and backend process/thread IDs.
- Warn that `EXPLAIN ANALYZE` executes the statement. The UI confirmation dialog must remain before `runQuery(undefined, "explain_analyze")`, and any new API/UI path that uses Analyze must preserve an explicit warning.
- Preserve PostgreSQL/MySQL differences: identifier quoting, placeholder syntax, schema/search_path handling, `EXPLAIN` formats, timeout settings, and multi-statement limitations. The MySQL pool does not enable `multipleStatements`.
- Preserve the maintenance-database drop guard in `PostgresAdapter.dropObject` and the typed-name confirmation in `DropDatabaseDialog`. Do not remove either.
- Do not bypass grid-edit validation: updates/deletes require primary-key columns, unknown column names are filtered against live table columns, and operations are capped at 500.

### UI and state

- Themes are driven by `usePreferencesStore` and `ThemeSync` (CSS variables + `dark` class) plus Monaco theme definitions in `components/sql-editor/editor.tsx`; `next-themes` is only the provider layer. Add colors in `constants/themes.ts` and keep both CSS and Monaco mappings synchronized.
- The five persisted Zustand stores use localStorage keys: `datagrip-connections`, `datagrip-editor`, `datagrip-explorer`, `datagrip-preferences`, `datagrip-workspace`. Do not rename keys without a migration.
- Never persist raw passwords or live `lastResult`/`explainPlan` payloads. `connection-store` strips `password` and marks live connections `requiresPassword`; `editor-store` drops result blobs in `partialize`.
- Settings toggles that exist in UI but are not read by runtime code (`compactMode`, `autoIntrospection`, `confirmBeforeDrop`, `restoreSession`, `restoreEditorTabs`, `showTemplatesByDefault`) must not be described as functional behavior. Check source before wiring or documenting them.
- `DataGrid` uses `@tanstack/react-table/legacy` (`useLegacyTable`, `LegacyColumnDef`), not the current v9 API. Keep legacy imports consistent unless performing a deliberate migration with tests.
- UI components use shadcn `base-mira` style with `@base-ui/react` primitives. Use the existing `components/ui/*` wrappers, `lucide-react` icons for app UI, and `@tabler/icons-react` only where existing primitives use it.

### Verification and reporting

- Use only these statuses: `PASS`, `FAIL`, `NOT RUN`, `BLOCKED`.
- Never claim an unexecuted command passed. Distinguish current-session runs from historical evidence in `PHASE_8_*_REPORT.md`.
- Unit test file: `tests/database-ide.test.ts` (9 tests, jsdom) passes with `npx vitest run tests/database-ide.test.ts`.
- `npm test` / `vitest run` also loads `tests/integration/` because only `tests/e2e/**` is excluded; integration tests require Docker services from `docker-compose.test.yml` on `127.0.0.1:54329`, `:33069`, and `:33079`. Report `BLOCKED` or `FAIL` accurately when services are unavailable.
- E2E tests require a built app and the test PostgreSQL; `playwright.config.ts` invokes `/home/farhan/.bun/bin/bun run start -- -p 3000` and `http://127.0.0.1:3000`. Note the machine-specific bun path.
- Suggested verification commands (use the project's available package manager; do not add commands that do not exist): `npm run typecheck`, `npm run lint`, `npx vitest run tests/database-ide.test.ts`, integration Vitest with Docker services, `npm run build`, and `npm run test:e2e` after prerequisites. There is no separate integration npm script.

## Task Routing

| Task | Read first | Use role/skill |
| --- | --- | --- |
| Add or change API route / session behavior | `project/api-contracts.md`, `instructions/api-route-changes.md`, `standards/api-security.md` | `agents/backend-api-engineer.md`, `skills/modify-database-api/SKILL.md` |
| Change SQL execution, cancel, transactions | `project/database-layer.md`, `instructions/transactions-and-cancellation.md` | `agents/backend-api-engineer.md`, `skills/manage-transactions/SKILL.md`, `skills/debug-query-cancellation/SKILL.md` |
| Add or fix an adapter / engine | `project/database-layer.md`, `instructions/new-database-adapter.md`, `standards/database-sql-safety.md` | `agents/database-adapter-engineer.md`, `skills/add-database-adapter/SKILL.md` |
| Edit explorer, dialogs, command palette, layout | `project/ui-architecture.md`, `instructions/database-explorer-and-dialogs.md`, `instructions/ui-components-and-themes.md` | `agents/database-ide-ux-engineer.md`, relevant exploration/management skills |
| Edit Zustand stores or localStorage | `project/state-management.md`, `instructions/state-and-persistence.md`, `standards/state-persistence.md` | `agents/frontend-engineer.md`, `skills/maintain-zustand-state/SKILL.md` |
| Grid editing, import/export, schema tools | `project/known-gaps.md`, `instructions/import-export.md`, `instructions/database-safety.md` | `agents/frontend-engineer.md`, `skills/edit-table-data/SKILL.md`, `skills/import-export-data/SKILL.md`, `skills/inspect-schema-tools/SKILL.md` |
| Schema metadata / DDL / object operations | `project/database-layer.md`, `instructions/metadata-and-ddl.md` | `agents/database-adapter-engineer.md`, `skills/browse-database-objects/SKILL.md` |
| Tests, verification, release checks | `project/testing-strategy.md`, `instructions/testing.md`, `workflows/release-readiness.md` | `agents/qa-test-engineer.md`, `skills/write-and-run-tests/SKILL.md` |
| Security review | `project/database-safety.md`, `workflows/security-review.md` | `agents/security-reviewer.md`, `skills/verify-database-safety/SKILL.md` |
| Documentation update | `standards/documentation-and-links.md`, `workflows/documentation-update.md` | `agents/documentation-maintainer.md` |

## Completion Expectations

Every coding task must end with a concise report covering:

- What changed and which files were touched.
- Behavior changes and explicit non-changes.
- Database safety impact (destructive SQL, identifier handling, session/transaction boundaries, credentials).
- Commands actually executed with exact statuses (`PASS`, `FAIL`, `NOT RUN`, `BLOCKED`) and relevant output, plus checks not run and why.
- Remaining risks, known gaps, or follow-up work.

For this documentation-directory task, no application code should be modified; only `.agents/**` and the root `AGENTS.md` pointer are within scope.
