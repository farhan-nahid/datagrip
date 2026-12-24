# Workflow: Release Readiness

Final quality gate before considering a change shippable or presenting a completion report. Uses only real observed evidence.

## 1. Scope and Diff Audit

- Run `git status --short` and `git diff --stat`; confirm only intended files changed. For docs-only tasks confirm no application code changed.
- Review the diff for debug code, leftover temp files, secrets, dependency/lockfile changes, generated `.next` artifacts, and unintended edits to `PHASE_8_*` reports or root `AGENTS.md` generated blocks.
- Confirm docs/.agents updates match actual behavior and gaps; ensure no false feature claims.

## 2. Required Checks by Change Type

| Change | Checks |
| --- | --- |
| Docs only | Link/path verification, source accuracy spot checks, `git status`/diff |
| Frontend/UI | `npm run typecheck`, `npm run lint`, unit tests; build + E2E if feasible |
| API/DB/Adapter | typecheck, lint, unit tests, integration tests with Docker fixtures (`tests/integration/db-integration.test.ts`), security checklist |
| Next.js config/build | typecheck, lint, `npm run build`; consider E2E with fixture |
| Release candidate | typecheck, lint, unit, integration (Docker), build, E2E (fixture + built server) |

Commands:
- `npm run typecheck`
- `npm run lint` (known warning: React Compiler `form.watch` in `components/connections/connection-dialog.tsx`; should be 0 errors)
- `npx vitest run tests/database-ide.test.ts` (9 unit tests)
- Integration: `docker compose -f docker-compose.test.yml up -d`, `npx vitest run tests/integration/db-integration.test.ts` (10 tests), then cleanup
- `npm run build`
- `npm run test:e2e` (requires built app + PG fixture + hardcoded Bun path)

Use `PASS`, `FAIL`, `NOT RUN`, or `BLOCKED` for every check; include evidence (test counts, failure reason). Do not convert blocked into pass.

## 3. Safety and Security Gate

Run through [`security-review.md`](./security-review.md) checklist applicable to the diff:
- CSRF/session/body-limit/Zod/sanitization/host policy intact.
- SQL parameterized/quoted; no silent destructive SQL; confirmations preserved; transactions atomic; cancel ownership intact; EXPLAIN ANALYZE warning preserved.
- No secrets/results persisted in localStorage; cookie flags intact.
- Known limitations recorded (`known-gaps.md`): no SQLite/MSSQL/MongoDB adapters, string-only host policy, MySQL metadata parity gaps, unwired preferences, ER card grid.

## 4. Hygiene

- Clean up Docker fixtures you started; remove temporary test databases/tables.
- Do not modify `test-results/` artifacts or commit generated files (`.next/`).
- Verify `.agents/` links and skill/agent required sections if docs touched.

## 5. Final Report

Use [`../templates/test-report.md`](../templates/test-report.md) and/or [`../templates/pull-request-template.md`](../templates/pull-request-template.md): what changed, files touched, behavior/non-changes, safety impact, commands with exact statuses and observed output, environment blockers, remaining gaps/risks, next steps.

## Related

- [`../project/testing-strategy.md`](../project/testing-strategy.md)
- [`../project/build-and-runtime.md`](../project/build-and-runtime.md)
- [`../agents/qa-test-engineer.md`](../agents/qa-test-engineer.md)
- [`../agents/tech-lead.md`](../agents/tech-lead.md)
