# `.agents/` Directory Creation Report

Generated for the DataGrip-inspired database IDE repository (`farhan-nahid/datagrip`, branch `main`). This directory is a repository-specific operating manual derived from checked-in source, configuration, and current-session command output. No application code was changed.

**Canonical entry point:** [`.agents/AGENTS.md`](./AGENTS.md)

## 1. Directory Tree

```text
.agents/
├── README.md
├── AGENTS.md
├── AGENT_DIRECTORY_REPORT.md
├── project/ (13)
│   ├── overview.md
│   ├── architecture.md
│   ├── tech-stack.md
│   ├── directory-map.md
│   ├── data-model.md
│   ├── state-management.md
│   ├── api-contracts.md
│   ├── database-layer.md
│   ├── database-safety.md
│   ├── ui-architecture.md
│   ├── testing-strategy.md
│   ├── build-and-runtime.md
│   └── known-gaps.md
├── instructions/ (15)
│   ├── development-workflow.md
│   ├── database-safety.md
│   ├── new-database-adapter.md
│   ├── api-route-changes.md
│   ├── state-and-persistence.md
│   ├── sql-editor-and-results.md
│   ├── database-explorer-and-dialogs.md
│   ├── security-and-sessions.md
│   ├── testing.md
│   ├── typecheck-lint-format.md
│   ├── ui-components-and-themes.md
│   ├── metadata-and-ddl.md
│   ├── transactions-and-cancellation.md
│   ├── import-export.md
│   └── nextjs-conventions.md
├── agents/ (9)
│   ├── tech-lead.md
│   ├── frontend-engineer.md
│   ├── backend-api-engineer.md
│   ├── database-adapter-engineer.md
│   ├── database-ide-ux-engineer.md
│   ├── security-reviewer.md
│   ├── qa-test-engineer.md
│   ├── code-reviewer.md
│   └── documentation-maintainer.md
├── skills/ (19 directories, each with SKILL.md)
│   ├── run-sql-query/SKILL.md
│   ├── explain-query-plan/SKILL.md
│   ├── manage-transactions/SKILL.md
│   ├── connect-data-source/SKILL.md
│   ├── discover-databases-and-schemas/SKILL.md
│   ├── edit-table-data/SKILL.md
│   ├── design-table/SKILL.md
│   ├── browse-database-objects/SKILL.md
│   ├── manage-databases/SKILL.md
│   ├── import-export-data/SKILL.md
│   ├── inspect-schema-tools/SKILL.md
│   ├── debug-query-cancellation/SKILL.md
│   ├── add-database-adapter/SKILL.md
│   ├── modify-database-api/SKILL.md
│   ├── maintain-zustand-state/SKILL.md
│   ├── write-and-run-tests/SKILL.md
│   ├── verify-database-safety/SKILL.md
│   ├── customize-editor-and-themes/SKILL.md
│   └── navigate-ide-shortcuts/SKILL.md
├── workflows/ (9)
│   ├── feature-development.md
│   ├── database-feature-delivery.md
│   ├── bug-fix.md
│   ├── security-review.md
│   ├── database-integration-verification.md
│   ├── e2e-verification.md
│   ├── release-readiness.md
│   ├── documentation-update.md
│   └── adapter-expansion.md
├── standards/ (7)
│   ├── typescript-react.md
│   ├── database-sql-safety.md
│   ├── api-security.md
│   ├── state-persistence.md
│   ├── testing-evidence.md
│   ├── ui-ux-and-accessibility.md
│   └── documentation-and-links.md
└── templates/ (5)
    ├── feature-plan.md
    ├── adapter-implementation-checklist.md
    ├── test-report.md
    ├── pull-request-template.md
    └── skill-template.md
```

Root [`AGENTS.md`](../AGENTS.md) was updated only by appending a pointer section after the existing Next.js-generated `BEGIN:nextjs-agent-rules` and `BEGIN:nextjs-agent-upgrade` blocks; both generated blocks are preserved verbatim.

## 2. Purpose of Each Section

| Section | Purpose |
| --- | --- |
| Root `.agents/` files | Entry point, index, and this completion report. [`README.md`](./README.md) maps every file; [`AGENTS.md`](./AGENTS.md) defines precedence, mandatory pre-reading, invariants, and task routing. |
| [`project/`](./project/overview.md) | Source-verified repository facts: product scope, architecture, stack, files, types, state, API contracts, database layer/safety, UI, testing, build/runtime, and known gaps. Read before modifying behavior. |
| [`instructions/`](./instructions/development-workflow.md) | Task-specific rules for implementing in areas such as routes, adapters, editor/results, explorer/dialogs, metadata/DDL, transactions/cancellation, import/export, security, testing, and Next.js conventions. |
| [`agents/`](./agents/tech-lead.md) | Nine role definitions with responsibilities, required project knowledge, required skills, workflow, security considerations, testing requirements, prohibitions, and expected completion report. |
| [`skills/`](./skills/run-sql-query/SKILL.md) | Nineteen repeatable procedures. Each `SKILL.md` has YAML `name`/`description` frontmatter plus Purpose, When to Use, Required Context, Project Architecture, Step-by-Step Workflow, Implementation Rules, Security Considerations, Testing Requirements, Common Mistakes, Completion Checklist, and Related Instructions. |
| [`workflows/`](./workflows/feature-development.md) | Multi-step playbooks connecting roles, skills, standards, and verification for features, database changes, bug fixes, security review, integration/E2E verification, release readiness, docs updates, and adapter expansion. |
| [`standards/`](./standards/typescript-react.md) | Enforceable rules for TypeScript/React, SQL safety, API security, state persistence, testing evidence, UI/accessibility, and documentation links. |
| [`templates/`](./templates/feature-plan.md) | Reusable formats for feature plans, adapter checklists, test reports, pull requests, and new skills. |

## 3. Agents

| Agent | Focus |
| --- | --- |
| [`tech-lead.md`](./agents/tech-lead.md) | Scoping, architecture decisions, layer ownership, risk and verification planning, final synthesis. |
| [`frontend-engineer.md`](./agents/frontend-engineer.md) | React/Next.js UI, Zustand stores, persistence, results grid, import/export, preferences/themes. |
| [`backend-api-engineer.md`](./agents/backend-api-engineer.md) | API routes, session/CSRF/validation pipeline, execution manager, transaction and cancellation flows. |
| [`database-adapter-engineer.md`](./agents/database-adapter-engineer.md) | PostgreSQL/MySQL/MariaDB adapters, pooling, metadata, DDL, engine-specific behavior, new engine work. |
| [`database-ide-ux-engineer.md`](./agents/database-ide-ux-engineer.md) | IDE shell, explorer, dialogs, command palette, shortcuts, themes, accessible interactions. |
| [`security-reviewer.md`](./agents/security-reviewer.md) | Threat-focused review of host policy, SQL safety, sessions, secrets, destructive actions, and error sanitization. |
| [`qa-test-engineer.md`](./agents/qa-test-engineer.md) | Unit/integration/E2E planning, Docker fixtures, evidence statuses (`PASS`/`FAIL`/`NOT RUN`/`BLOCKED`), cleanup. |
| [`code-reviewer.md`](./agents/code-reviewer.md) | Correctness, contract consistency, safety/security compliance, regression risk, test adequacy. |
| [`documentation-maintainer.md`](./agents/documentation-maintainer.md) | Keeps `.agents/` and docs accurate, linked, and honest against source; preserves root generated blocks. |

## 4. Skills

| Skill | Purpose |
| --- | --- |
| [`run-sql-query`](./skills/run-sql-query/SKILL.md) | Run SQL through Monaco/editor-store, `/api/db/query`, execution manager, and results panel. |
| [`explain-query-plan`](./skills/explain-query-plan/SKILL.md) | Use engine-specific `EXPLAIN` wrapping, confirmation-gated `EXPLAIN ANALYZE`, and plan tree view. |
| [`manage-transactions`](./skills/manage-transactions/SKILL.md) | Auto/manual transaction modes, pinned clients, commit/rollback, session checks, 10-minute cleanup. |
| [`connect-data-source`](./skills/connect-data-source/SKILL.md) | Add/test/connect/disconnect/reconnect data sources with password and host-policy handling. |
| [`discover-databases-and-schemas`](./skills/discover-databases-and-schemas/SKILL.md) | Lazy discovery of databases, schemas, objects, columns, properties, and DDL. |
| [`edit-table-data`](./skills/edit-table-data/SKILL.md) | Stage and apply grid edits via `/api/db/grid-edit` with PK checks, parameterization, transaction. |
| [`design-table`](./skills/design-table/SKILL.md) | Table designer and create-table DDL with quoted identifiers and engine-specific types. |
| [`browse-database-objects`](./skills/browse-database-objects/SKILL.md) | Explorer navigation, lazy loading, context menus, properties/DDL, honest placeholder behavior. |
| [`manage-databases`](./skills/manage-databases/SKILL.md) | Local database visibility selection versus confirmed/guarded `DROP DATABASE`. |
| [`import-export-data`](./skills/import-export-data/SKILL.md) | CSV/JSON import through grid-edit and result export/copy (CSV, JSON, HTML `.xls`, TSV). |
| [`inspect-schema-tools`](./skills/inspect-schema-tools/SKILL.md) | Schema diagram card grid and basic schema comparison, with current limitations. |
| [`debug-query-cancellation`](./skills/debug-query-cancellation/SKILL.md) | Trace `executionId`, `AbortController`, cancel route, `pg_cancel_backend`, and MySQL `KILL QUERY`. |
| [`add-database-adapter`](./skills/add-database-adapter/SKILL.md) | End-to-end new engine or adapter capability work across interface, managers, API, UI, tests, docs. |
| [`modify-database-api`](./skills/modify-database-api/SKILL.md) | Change or add `/api/db` route and matching client contracts safely. |
| [`maintain-zustand-state`](./skills/maintain-zustand-state/SKILL.md) | Modify stores/persistence safely with partialize, versions, migrations, and secret/result stripping. |
| [`write-and-run-tests`](./skills/write-and-run-tests/SKILL.md) | Author and run unit/integration/E2E tests with fixtures and honest evidence. |
| [`verify-database-safety`](./skills/verify-database-safety/SKILL.md) | Audit changes against SQL safety, sessions, transactions, credentials, confirmations, and cancellation rules. |
| [`customize-editor-and-themes`](./skills/customize-editor-and-themes/SKILL.md) | Preferences, Monaco configuration/completion/formatting, 10 themes kept in sync with CSS variables. |
| [`navigate-ide-shortcuts`](./skills/navigate-ide-shortcuts/SKILL.md) | Implemented keyboard shortcuts, command palette, search everywhere, and tool windows. |

## 5. Workflows

- [`feature-development.md`](./workflows/feature-development.md) — intake, layer analysis, safety assessment, implementation, verification, report.
- [`database-feature-delivery.md`](./workflows/database-feature-delivery.md) — contract/SQL design, cross-layer delivery, engine differences, integration verification.
- [`bug-fix.md`](./workflows/bug-fix.md) — reproduce, localize, fix without weakening safety, verify, report.
- [`security-review.md`](./workflows/security-review.md) — threat model and checklist for routes, SQL, sessions, secrets, persistence, confirmations.
- [`database-integration-verification.md`](./workflows/database-integration-verification.md) — Docker fixture services/ports, running 10 integration tests, reporting blockers honestly.
- [`e2e-verification.md`](./workflows/e2e-verification.md) — Playwright prerequisites, exact selectors/flow, machine-specific Bun server command, honest statuses.
- [`release-readiness.md`](./workflows/release-readiness.md) — diff audit, change-type check matrix, safety gate, hygiene, final evidence report.
- [`documentation-update.md`](./workflows/documentation-update.md) — sources of truth, affected docs, edit rules, link/source validation, scope confirmation.
- [`adapter-expansion.md`](./workflows/adapter-expansion.md) — feasibility, adapter interface, server/client wiring, fixtures/tests, verification and reporting.

## 6. Project Rules Captured

### Precedence and Source Accuracy

1. User's explicit current-task requirements.
2. Verified repository architecture and implementation from checked-in source/config.
3. [`.agents/AGENTS.md`](./AGENTS.md) and linked knowledge base.
4. Task-specific instructions and skills.
5. General conventions/model knowledge.

Do not invent features, routes, commands, dependencies, engines, or env vars. Treat root `README.md` as generic boilerplate and `PHASE_8_*_REPORT.md` as historical evidence, not current proof.

### Database and Security Rules

- Only PostgreSQL and MySQL/MariaDB have live adapters; SQLite, SQL Server, and MongoDB choices exist in types/UI but `getAdapterForConfig()` throws and local metadata fallback applies.
- No silent destructive SQL (`DROP`, `TRUNCATE`, `DELETE`/`UPDATE` without `WHERE`, `ALTER ... DROP`); keep confirmations, typed-name `DropDatabaseDialog`, and PostgreSQL maintenance-database guard.
- Parameterize values (`$n` for PostgreSQL, `?` for MySQL/MariaDB); validate/quote identifiers with `quotePgIdent`/`quoteMysqlIdent`; keep numeric timeout bounds/flooring; MySQL `multipleStatements` remains disabled.
- Preserve transaction boundaries and pinned-client lifecycle, including 10-minute auto-rollback cleanup; grid-edit requires PKs for update/delete, live-column validation, ≤500 ops, and transactional rollback.
- Session ownership: `datagrip_session` cookie; `getConnectionConfig(id, sessionId)`, cancel and transaction ownership checks; server state in `globalThis` maps.
- Never leak credentials; passwords stripped from localStorage persistence, `connectionUrl` persisted as entered (caveat), errors sanitized with `sanitizeDbError`.
- Preserve CSRF origin check, 2 MB body limit, Zod bounds, metadata-host blocks, production host allowlist; document that `validateHostPolicy` is string-only with no DNS/IP/IPv6 resolution.
- `EXPLAIN ANALYZE` confirmation warning must remain; it executes the statement.
- Cancellation uses `executionId` tracking, `AbortController`, `/api/db/query/cancel`, parameterized backend cancel; set `cancelled` flag before backend cancel.
- Preserve engine differences: quoting, placeholders, `search_path`, EXPLAIN wrapper/parser, timeout behavior (MariaDB skips MySQL `max_execution_time`), metadata parity gaps.

### State and UI Rules

- Five persisted Zustand stores and their localStorage keys (`datagrip-connections`, `datagrip-editor`, `datagrip-explorer`, `datagrip-preferences`, `datagrip-workspace`) must not be renamed without migration.
- Never persist raw passwords, results, plan payloads, logs, runtime loading/transaction state, or dialog open states.
- TanStack Query is used only in `manage-databases-dialog.tsx` and `explorer-dialogs.tsx`; most data fetching uses direct `fetch` plus Zustand.
- Themes come from `usePreferencesStore` + `ThemeSync` CSS variables + Monaco theme definitions in `constants/themes.ts`; keep both synchronized.
- `DataGrid` uses `@tanstack/react-table/legacy`; Monaco is dynamically imported with `ssr: false`.
- Unwired preferences (`compactMode`, `autoIntrospection`, `confirmBeforeDrop`, `restoreSession`, `restoreEditorTabs`, `showTemplatesByDefault`) must not be described as functional or used to bypass confirmations.
- Preserve accessibility/test-facing labels and ids listed in project/UI docs; dialogs/confirmations must remain explicit.

### Verification and Evidence Rules

- Statuses are strictly `PASS`, `FAIL`, `NOT RUN`, or `BLOCKED`. Never report unexecuted checks as passing.
- Required check commands are those in `package.json`: `npm run typecheck`, `npm run lint`, `npx vitest run tests/database-ide.test.ts`, integration Vitest with Docker fixtures (no separate npm script), `npm run build`, `npm run test:e2e`.
- `vitest.config.ts` excludes only `tests/e2e/**`, so `npm test` also runs integration tests and fails when Docker fixtures are down.
- Playwright config uses `127.0.0.1:3000` and hardcodes `/home/farhan/.bun/bin/bun run start -- -p 3000`; E2E needs the PostgreSQL fixture on port 54329 and a built app.
- Do not modify `test-results/`, historical `PHASE_8_*` reports, or root generated `AGENTS.md` blocks.

## 7. Incomplete Documentation

All files required by the directory contract were created and populated; none are intentionally empty placeholders. The following are **documented repository gaps or unexecuted validation**, not missing `.agents/` files:

- SQLite, SQL Server, and MongoDB adapters/execution support remain unimplemented and are documented as gaps.
- `validateHostPolicy` lacks DNS resolution/private IP/IPv6 range checks; documented as a limitation.
- MySQL/MariaDB metadata/DDL parity, ER relationship graphs, full CSV quoting, real `.xlsx` export, and several settings toggles remain unimplemented/incomplete; recorded in [`project/known-gaps.md`](./project/known-gaps.md).
- Root `README.md` remains generic Next.js/shadcn boilerplate and was intentionally not rewritten.
- Integration/E2E/build verification cannot be claimed from this session: Docker fixture services were unavailable when checked and build/E2E were not run. Historical evidence in root `PHASE_8_*_REPORT.md` files is identified as historical only.

## 8. Future Improvements

- Replace the machine-specific Playwright webServer command with a portable command in a future application change, and add an npm script or documented workflow for integration tests.
- Run full integration tests (`docker compose -f docker-compose.test.yml up -d`) and E2E against a fresh build when the environment supports Docker fixtures; update this report with current evidence.
- Wire or remove the unimplemented preference toggles, and document behavior when implemented.
- Strengthen `validateHostPolicy` with DNS resolution and private/link-local range checks, plus unit tests, if SSRF hardening is in scope.
- Add adapter support for one of the UI-exposed engines only after implementing the full interface, pooling, execution, security, tests, and docs per [`workflows/adapter-expansion.md`](./workflows/adapter-expansion.md).
- Expand E2E coverage beyond the single happy path and reduce reliance on placeholder menu entries.
- Keep `.agents/` synchronized whenever routes, schemas, commands, selectors, persistence shapes, or engine capabilities change; re-run the link/path check described in [`standards/documentation-and-links.md`](./standards/documentation-and-links.md).

## 9. Validation and Evidence Status

Current-session checks performed in this environment:

| Check | Status | Evidence / notes |
| --- | --- | --- |
| Deliverable inventory/counts | PASS | Root docs present; `project/` 13, `instructions/` 15, `agents/` 9, `skills/` 19 dirs with 19 `SKILL.md`, `workflows/` 9, `standards/` 7, `templates/` 5. |
| Skill structure | PASS | All 19 skills have matching frontmatter `name` and all 11 required sections. |
| Agent structure | PASS | All 9 agent files have all 10 required sections. |
| Internal Markdown links | PASS | Link checker over `.agents/**/*.md` after this report was written found 0 broken relative links. |
| Source accuracy review | PASS | Versions, scripts, routes, schemas, store keys, engine support, fixture ports/credentials, and selectors verified against source/config; known limitations documented. |
| `npm run typecheck` | PASS | `tsc --noEmit` exited successfully with no diagnostics. |
| `npm run lint` | PASS (with warning) | 0 errors; 1 pre-existing React Compiler warning at `components/connections/connection-dialog.tsx:194` for `form.watch`. |
| `npx vitest run tests/database-ide.test.ts` | PASS | `Test Files 1 passed (1)`, `Tests 9 passed (9)`. Vite config `__dirname` deprecation warning observed. |
| `npm test` / integration | FAIL (environment) / BLOCKED | Earlier current-session run: unit tests passed; integration tests failed with `ECONNREFUSED 127.0.0.1:54329`. `docker ps` showed no running containers, so `tests/integration/db-integration.test.ts` could not run against fixtures. |
| `npm run build` | NOT RUN | Documentation-only task. |
| `npm run test:e2e` | NOT RUN | Documentation-only task; also requires built app, PostgreSQL fixture, and machine-specific Bun path. Historical `PHASE_8_E2E_REPORT.md` is not current evidence. |
| Application code changes | PASS (none) | `git status`/diff limited to `.agents/**` plus the root `AGENTS.md` pointer section; no files under `app/`, `components/`, `lib/`, `stores/`, `tests/`, `types/`, etc. changed. |

### Historical Evidence Caveat

Root `PHASE_8_E2E_REPORT.md`, `PHASE_8_INTEGRATION_REPORT.md`, `PHASE_8_PERFORMANCE_REPORT.md`, and `PHASE_8_SECURITY_REPORT.md` were created before this documentation task and contain historical evidence and NOT RUN items. They were read for context and left unmodified; none of their results are claimed as current-session test passes.
