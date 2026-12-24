# `.agents/` — DataGrip Repository Agent Directory

This directory contains the repository-specific operating manual for AI coding agents and humans working on the Next.js database IDE in this repo. It is derived from the checked-in source under `app/`, `components/`, `features` (none present), `lib/`, `stores/`, `types/`, `tests/`, and the root configuration files.

Canonical entry point: [`AGENTS.md`](./AGENTS.md).

## Directory Map

Counts match the directory contract: 2 root docs, 13 project docs, 15 instruction docs, 9 agent definitions, 19 skills, 9 workflows, 7 standards, 5 templates, and this final report.

### Root

- [`AGENTS.md`](./AGENTS.md) — precedence rules, mandatory pre-reading, core repository invariants, and task routing.
- [`README.md`](./README.md) — this index.
- [`AGENT_DIRECTORY_REPORT.md`](./AGENT_DIRECTORY_REPORT.md) — creation inventory, validation results, evidence status, and future improvements.

### `project/` — repository facts (13 files)

- [`project/overview.md`](./project/overview.md) — product scope and implemented capabilities.
- [`project/architecture.md`](./project/architecture.md) — end-to-end runtime flow and module layering.
- [`project/tech-stack.md`](./project/tech-stack.md) — verified dependency versions and actual usage.
- [`project/directory-map.md`](./project/directory-map.md) — source tree and file responsibilities.
- [`project/data-model.md`](./project/data-model.md) — TypeScript domain types and adapter DTOs.
- [`project/state-management.md`](./project/state-management.md) — Zustand stores and persistence behavior.
- [`project/api-contracts.md`](./project/api-contracts.md) — route handlers, schemas, responses, and status codes.
- [`project/database-layer.md`](./project/database-layer.md) — adapters, pooling, execution manager, explain parser.
- [`project/database-safety.md`](./project/database-safety.md) — database and API safety invariants.
- [`project/ui-architecture.md`](./project/ui-architecture.md) — IDE shell, panels, dialogs, shortcuts, themes.
- [`project/testing-strategy.md`](./project/testing-strategy.md) — Vitest, integration, Playwright, and evidence rules.
- [`project/build-and-runtime.md`](./project/build-and-runtime.md) — scripts, config, environment, and runtime constraints.
- [`project/known-gaps.md`](./project/known-gaps.md) — verified limitations, placeholders, and unexecuted checks.

### `instructions/` — task-level rules (15 files)

- [`instructions/development-workflow.md`](./instructions/development-workflow.md)
- [`instructions/database-safety.md`](./instructions/database-safety.md)
- [`instructions/new-database-adapter.md`](./instructions/new-database-adapter.md)
- [`instructions/api-route-changes.md`](./instructions/api-route-changes.md)
- [`instructions/state-and-persistence.md`](./instructions/state-and-persistence.md)
- [`instructions/sql-editor-and-results.md`](./instructions/sql-editor-and-results.md)
- [`instructions/database-explorer-and-dialogs.md`](./instructions/database-explorer-and-dialogs.md)
- [`instructions/security-and-sessions.md`](./instructions/security-and-sessions.md)
- [`instructions/testing.md`](./instructions/testing.md)
- [`instructions/typecheck-lint-format.md`](./instructions/typecheck-lint-format.md)
- [`instructions/ui-components-and-themes.md`](./instructions/ui-components-and-themes.md)
- [`instructions/metadata-and-ddl.md`](./instructions/metadata-and-ddl.md)
- [`instructions/transactions-and-cancellation.md`](./instructions/transactions-and-cancellation.md)
- [`instructions/import-export.md`](./instructions/import-export.md)
- [`instructions/nextjs-conventions.md`](./instructions/nextjs-conventions.md)

### `agents/` — role definitions (9 files)

- [`agents/tech-lead.md`](./agents/tech-lead.md)
- [`agents/frontend-engineer.md`](./agents/frontend-engineer.md)
- [`agents/backend-api-engineer.md`](./agents/backend-api-engineer.md)
- [`agents/database-adapter-engineer.md`](./agents/database-adapter-engineer.md)
- [`agents/database-ide-ux-engineer.md`](./agents/database-ide-ux-engineer.md)
- [`agents/security-reviewer.md`](./agents/security-reviewer.md)
- [`agents/qa-test-engineer.md`](./agents/qa-test-engineer.md)
- [`agents/code-reviewer.md`](./agents/code-reviewer.md)
- [`agents/documentation-maintainer.md`](./agents/documentation-maintainer.md)

### `skills/` — procedural skills (19 `SKILL.md` files)

- [`skills/run-sql-query/SKILL.md`](./skills/run-sql-query/SKILL.md)
- [`skills/explain-query-plan/SKILL.md`](./skills/explain-query-plan/SKILL.md)
- [`skills/manage-transactions/SKILL.md`](./skills/manage-transactions/SKILL.md)
- [`skills/connect-data-source/SKILL.md`](./skills/connect-data-source/SKILL.md)
- [`skills/discover-databases-and-schemas/SKILL.md`](./skills/discover-databases-and-schemas/SKILL.md)
- [`skills/edit-table-data/SKILL.md`](./skills/edit-table-data/SKILL.md)
- [`skills/design-table/SKILL.md`](./skills/design-table/SKILL.md)
- [`skills/browse-database-objects/SKILL.md`](./skills/browse-database-objects/SKILL.md)
- [`skills/manage-databases/SKILL.md`](./skills/manage-databases/SKILL.md)
- [`skills/import-export-data/SKILL.md`](./skills/import-export-data/SKILL.md)
- [`skills/inspect-schema-tools/SKILL.md`](./skills/inspect-schema-tools/SKILL.md)
- [`skills/debug-query-cancellation/SKILL.md`](./skills/debug-query-cancellation/SKILL.md)
- [`skills/add-database-adapter/SKILL.md`](./skills/add-database-adapter/SKILL.md)
- [`skills/modify-database-api/SKILL.md`](./skills/modify-database-api/SKILL.md)
- [`skills/maintain-zustand-state/SKILL.md`](./skills/maintain-zustand-state/SKILL.md)
- [`skills/write-and-run-tests/SKILL.md`](./skills/write-and-run-tests/SKILL.md)
- [`skills/verify-database-safety/SKILL.md`](./skills/verify-database-safety/SKILL.md)
- [`skills/customize-editor-and-themes/SKILL.md`](./skills/customize-editor-and-themes/SKILL.md)
- [`skills/navigate-ide-shortcuts/SKILL.md`](./skills/navigate-ide-shortcuts/SKILL.md)

### `workflows/` — multi-step playbooks (9 files)

- [`workflows/feature-development.md`](./workflows/feature-development.md)
- [`workflows/database-feature-delivery.md`](./workflows/database-feature-delivery.md)
- [`workflows/bug-fix.md`](./workflows/bug-fix.md)
- [`workflows/security-review.md`](./workflows/security-review.md)
- [`workflows/database-integration-verification.md`](./workflows/database-integration-verification.md)
- [`workflows/e2e-verification.md`](./workflows/e2e-verification.md)
- [`workflows/release-readiness.md`](./workflows/release-readiness.md)
- [`workflows/documentation-update.md`](./workflows/documentation-update.md)
- [`workflows/adapter-expansion.md`](./workflows/adapter-expansion.md)

### `standards/` — enforceable standards (7 files)

- [`standards/typescript-react.md`](./standards/typescript-react.md)
- [`standards/database-sql-safety.md`](./standards/database-sql-safety.md)
- [`standards/api-security.md`](./standards/api-security.md)
- [`standards/state-persistence.md`](./standards/state-persistence.md)
- [`standards/testing-evidence.md`](./standards/testing-evidence.md)
- [`standards/ui-ux-and-accessibility.md`](./standards/ui-ux-and-accessibility.md)
- [`standards/documentation-and-links.md`](./standards/documentation-and-links.md)

### `templates/` — reusable task templates (5 files)

- [`templates/feature-plan.md`](./templates/feature-plan.md)
- [`templates/adapter-implementation-checklist.md`](./templates/adapter-implementation-checklist.md)
- [`templates/test-report.md`](./templates/test-report.md)
- [`templates/pull-request-template.md`](./templates/pull-request-template.md)
- [`templates/skill-template.md`](./templates/skill-template.md)

## How to Use This Directory

1. Read [`AGENTS.md`](./AGENTS.md) first. It defines precedence and routing.
2. Read the relevant `project/` documents before changing code. Many existing assumptions are easy to get wrong, especially supported engines, persistence, and transaction behavior.
3. Follow the matching `instructions/` and `skills/` documents. Each skill carries the mandatory completion checklist.
4. Select an `agents/` role definition when acting as a specialized reviewer, implementer, or tester.
5. Use `workflows/` for multi-step changes and `templates/` for consistent reporting.
6. Never report a check as `PASS` unless you actually ran it and captured its result. Use only `PASS`, `FAIL`, `NOT RUN`, or `BLOCKED`.

## Quick Facts Verified in Source

- Framework: Next.js 16.5.1 App Router with React 19.3.1 and strict TypeScript 5.
- Live database engines: PostgreSQL (`PostgresAdapter`) and MySQL/MariaDB (`MysqlAdapter`). SQLite, SQL Server, and MongoDB appear in UI enums but have no adapter.
- Client state: five Zustand stores persisted in `localStorage`; TanStack Query is mounted and used only in two dialogs.
- Editor: Monaco loaded dynamically with client-only rendering, SQL keyword/catalog completion, and four editor shortcuts.
- Server DB connections are session-scoped through cookie `datagrip_session` and stored in `globalThis` maps.
- Destructive SQL, grid editing, transactions, cancellation, EXPLAIN ANALYZE warning, CSRF, SSRF checks, and credential redaction all have specific rules in [`project/database-safety.md`](./project/database-safety.md).
- Current verification evidence and historical Phase 8 report results are summarized in [`AGENT_DIRECTORY_REPORT.md`](./AGENT_DIRECTORY_REPORT.md).
