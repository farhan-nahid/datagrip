# Workflow: Security Review

Structured review for security/safety-sensitive changes in this repository. Pairs with [`../agents/security-reviewer.md`](../agents/security-reviewer.md) and [`../skills/verify-database-safety/SKILL.md`](../skills/verify-database-safety/SKILL.md).

## 1. Scope and Threat Model

- List changed files/routes/stores/adapters and data flows.
- Threat surface for this app: untrusted connection host/port/URL, arbitrary SQL execution by design, object/identifier names, multi-user/process session boundary assumptions, browser localStorage persistence, error messages, destructive operations, EXPLAIN ANALYZE side effects, cancellation.
- Remember this is a local/single-user IDE with anonymous session cookie, no authentication. Note risks of exposing it remotely; do not claim auth exists.

## 2. Checklist

**Request hardening**
- [ ] Every changed route calls `verifyCsrfOrigin(request)`.
- [ ] `getOrCreateSessionId()` used; session cookie flags unchanged (`httpOnly`, `sameSite: strict`, `secure` prod).
- [ ] `parseJsonWithLimit` used (2 MB cap) before JSON parse.
- [ ] Zod schemas enforce bounds/enums/discriminated unions; no unbounded strings/arrays.
- [ ] `sanitizeDbError` wraps all error responses; no raw driver messages/configs/secrets.

**Host policy**
- [ ] `validateHostPolicy(merged.host)` called before adapter connection.
- [ ] Metadata hosts block intact (`169.254.169.254`, `metadata.google.internal`, `100.100.100.200`); production allowlist/`ALLOWED_DB_HOSTS` behavior intact.
- [ ] Known limitation documented: no DNS/IP resolution/private IPv6 checks. Do not claim complete SSRF protection.

**Ownership / isolation**
- [ ] `getConnectionConfig(id, sessionId)`, `removeConnectionConfig(id, sessionId)`, `cancelActiveQuery(execId, sessionId)`, transaction execute/commit/rollback session checks intact.
- [ ] No route accepts inline configs to run queries; registration only through `/api/db/connections`.
- [ ] Active queries/transactions deleted in `finally`/after completion; no cross-session leaks.

**SQL safety**
- [ ] Values parameterized (`$n`/`?`); identifiers quoted with `quotePgIdent`/`quoteMysqlIdent`; timeout numbers `Math.floor` + Zod bounds.
- [ ] Grid edit PK enforcement for update/delete; column validation against live columns; ≤500 ops; transaction rollback.
- [ ] `multipleStatements` not enabled; engine branches explicit (MariaDB timeout guard).
- [ ] Destructive operations require confirmations (`ConfirmDialog`, typed-name `DropDatabaseDialog`, PG maintenance DB guard); no silent destructive path; `confirmBeforeDrop` not wired as bypass.
- [ ] EXPLAIN ANALYZE warning/confirmation preserved.

**Secrets and persistence**
- [ ] Passwords never in localStorage/Zustand persisted state or logs/docs; `connection-store` partialize stripping intact.
- [ ] `editor-store` does not persist `lastResult`/`explainPlan`; no secret-bearing data added to preferences/workspace.
- [ ] `connectionUrl` persistence noted as potential secret exposure; no expansion.
- [ ] Tests/docs use only local fixture credentials or placeholders, no real secrets.

## 3. Verify

- Run `npm run typecheck`, `npm run lint`, unit tests, integration tests with fixtures if DB/API changed (or mark `BLOCKED`).
- Check tests include negative/security cases; don't accept weakened assertions.
- Prepare findings with severity (`blocker`/`major`/`minor`/`note`), file:line, impact, remediation, and whether fixed or accepted risk. Use [`../templates/test-report.md`](../templates/test-report.md) or PR template.

## 4. Report

Summarize checklist outcomes, findings/fixes, commands/tests run with exact statuses, residual gaps (e.g., string-only SSRF policy, anonymous session model, MySQL metadata parity), and required follow-ups.

## Related

- [`../instructions/security-and-sessions.md`](../instructions/security-and-sessions.md)
- [`../standards/api-security.md`](../standards/api-security.md)
- [`../standards/database-sql-safety.md`](../standards/database-sql-safety.md)
- [`../project/database-safety.md`](../project/database-safety.md)
