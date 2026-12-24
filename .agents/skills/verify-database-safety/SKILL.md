---
name: verify-database-safety
description: Audit a change against this repo's database safety rules—no silent destructive SQL, parameterization/quoting, transaction/Session isolation, credential handling, cancellation, and EXPLAIN ANALYZE warnings.
---

# Verify Database Safety

## Purpose

Provide a concrete checklist and evidence-based verification procedure for safety/security review of DataGrip IDE changes, especially routes, adapters, execution manager, stores, and destructive UI paths.

## When to Use

- Before approving/merging any change touching SQL, APIs, transactions, sessions, persistence, or destructive dialogs.
- Reviewing security-sensitive fixes or preparing a security report.

## Required Context

- [`../project/database-safety.md`](../../project/database-safety.md), [`../project/api-contracts.md`](../../project/api-contracts.md), [`../project/database-layer.md`](../../project/database-layer.md), [`../project/state-management.md`](../../project/state-management.md), [`../project/known-gaps.md`](../../project/known-gaps.md).
- [`../standards/database-sql-safety.md`](../../standards/database-sql-safety.md), [`../standards/api-security.md`](../../standards/api-security.md), [`../standards/state-persistence.md`](../../standards/state-persistence.md).
- Source under `lib/database/**`, `app/api/db/**`, `stores/**`, `components/**`.

## Project Architecture

Security boundary spans API routes (`verifyCsrfOrigin`, `getOrCreateSessionId`, `parseJsonWithLimit`, Zod schemas, `getConnectionConfig` ownership, `sanitizeDbError`, `validateHostPolicy`), managers (`connection-manager.ts` global session maps/pools; `execution-manager.ts` activeQueries/transactions with session checks, numeric timeout interpolation, parameterized cancel and 10-min auto-rollback), adapters (`quotePgIdent`/`quoteMysqlIdent`, catalog queries, maintenance DB drop guard in PG), client persistence (`connection-store` strips password/forces disconnected; `editor-store` strips results/plans), UI confirmations (ConfirmDialog, DropDatabaseDialog typed name, EXPLAIN ANALYZE dialog), grid-edit (live-column validation, PK requirement for update/delete, ≤500 ops, transaction, parameterized values/quoted identifiers). Known gap: host policy is string-only without DNS/IP resolution.

## Step-by-Step Workflow

1. Identify changed files and trace each data path: client request → route middleware steps → session config lookup → manager/adapter SQL → response/error → client state/toast.
2. Check destructive SQL: any `DROP`/`TRUNCATE`/`DELETE` without WHERE/`ALTER DROP`; verify explicit UI confirmation, typed-name drop dialog, maintenance DB guard, no silent automated path, and `confirmBeforeDrop` preference isn't bypass.
3. Check SQL construction: all values placeholders (`$1`/`?`), all dynamic identifiers quoted via helpers, numeric timeout floor+Zod bounds, no raw request interpolation, no `multipleStatements` enabled.
4. Check transactions: atomic grouping with rollback, pinned client release only in commit/rollback/error/cleanup, session/connection ownership checks in execute/commit/rollback, timer cleared.
5. Check sessions/credentials: `getConnectionConfig(id, sessionId)` everywhere, CSRF/body-limit/Zod/sanitization intact, host policy/metadata block unchanged, cookie flags intact, no password/result persistence or logging, errors sanitized.
6. Check cancellation/EXPLAIN: `executionId` tracking, owner-only cancel, `cancelled` flag before backend cancel, cancel query parameterized; EXPLAIN ANALYZE confirmation warning before execution.
7. Check engines: explicit PG vs MySQL/MariaDB branches, no claims of SQLite/MSSQL/MongoDB support, MariaDB timeout guard documented.
8. Review tests: safety assertions present/updated; run typecheck/lint/unit, integration with Docker fixtures if available; report `PASS`/`FAIL`/`NOT RUN`/`BLOCKED` with evidence.
9. Record findings by severity with file:line references and remediation; use template [`../templates/test-report.md`](../../templates/test-report.md) or security review format.

## Implementation Rules

- Do not weaken any guard to resolve failures. Report conflict with `standards/` and stop if user requirement conflicts.
- Do not claim DNS/IP SSRF protection exists; document the limitation from `known-gaps.md` if relevant.
- Verify against source, not docs/assumptions; docs can drift.
- Apply same rules to new routes/adapters/UI paths as existing ones.

## Security Considerations

- This skill is itself security-sensitive: never run destructive SQL against non-fixture databases during verification.
- Don't paste real credentials/tokens into findings; reference file paths/symbols.
- Treat `connectionUrl` persisted-as-entered as a potential secret leak; flag any expansion.
- Keep metadata host blocks and production host allowlist unchanged; note `ALLOW_ANY_DB_HOST=true` bypass exists and should be documented.

## Testing Requirements

- Unit: validation/sanitization/host policy/quoting/parser tests (`tests/database-ide.test.ts`).
- Integration: timeout/cancel/session isolation/transaction rollback/commit/grid operations against fixtures (`tests/integration/db-integration.test.ts`) when available; otherwise `BLOCKED`.
- Typecheck/lint required. Evidence must be observed, not historical reports.

## Common Mistakes

- Assuming parameterized query because it uses template literals; actually interpolating values/identifiers.
- Missing `sessionId` argument on lookup/remove/cancel/transaction calls.
- Storing password or results in localStorage by adding a persisted field accidentally.
- Removing/weakening confirmation dialog for convenience or wiring `confirmBeforeDrop` to bypass.
- Reporting `npm test` passed when integration services were down.
- Overstating SSRF protection or engine support in summary.

## Completion Checklist

- [ ] Every SQL path parameterized/quoted; no silent destructive operations.
- [ ] Transactions atomic/pinned client lifecycle/session checks verified.
- [ ] CSRF/body limit/Zod/sanitize/host policy/cookie flags intact.
- [ ] No secrets/results persisted or logged; EXPLAIN ANALYZE/cancel/confirmations preserved.
- [ ] Findings with evidence, tests statuses recorded honestly, limitations documented.

## Related Instructions

- [`../instructions/database-safety.md`](../../instructions/database-safety.md)
- [`../instructions/security-and-sessions.md`](../../instructions/security-and-sessions.md)
- [`../instructions/transactions-and-cancellation.md`](../../instructions/transactions-and-cancellation.md)
- [`../standards/database-sql-safety.md`](../../standards/database-sql-safety.md)
