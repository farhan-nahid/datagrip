# Standard: Testing Evidence

Mandatory reporting rules for verification in this repository. Reference: [`../project/testing-strategy.md`](../project/testing-strategy.md).

## Status Vocabulary

Use only these four statuses for any check/test/command:

- `PASS` — executed in the current session and observed to succeed.
- `FAIL` — executed and observed to fail (include error summary).
- `NOT RUN` — deliberately not executed (state why, e.g., out of scope or prerequisite not requested).
- `BLOCKED` — could not execute due to environment/prerequisite (state blocker, e.g., Docker services unavailable, ECONNREFUSED, missing built server).

Never use "should pass", "likely passes", "passed previously" as current evidence. Historical results from `PHASE_8_E2E_REPORT.md`, `PHASE_8_INTEGRATION_REPORT.md`, `PHASE_8_PERFORMANCE_REPORT.md`, `PHASE_8_SECURITY_REPORT.md` must be labeled historical, not current-session.

## Required Commands and Prerequisites

| Check | Command | Prerequisites | Notes |
| --- | --- | --- | --- |
| Type check | `npm run typecheck` | deps installed | Required for TS/code changes |
| Lint | `npm run lint` | deps installed | 0 errors; one known React Compiler warning on `form.watch` in `components/connections/connection-dialog.tsx` |
| Unit tests | `npx vitest run tests/database-ide.test.ts` | deps installed | 9 tests, jsdom |
| Integration tests | `npx vitest run tests/integration/db-integration.test.ts` | Docker fixtures from `docker-compose.test.yml` (PG 54329, MySQL 33069, MariaDB 33079) | 10 tests; no dedicated npm script |
| All Vitest | `npm test` | Docker fixtures for full pass | Includes integration; fails with ECONNREFUSED if services down |
| Build | `npm run build` | deps installed | Recommended for UI/Next changes |
| E2E | `npm run test:e2e` | PostgreSQL fixture on 54329, built app at 127.0.0.1:3000, `/home/farhan/.bun/bin/bun` path in `playwright.config.ts` | Single happy-path spec; preserves selectors listed in project docs |

`npm run format` is a write action (`prettier --write`), not verification. There is no `test:integration` script; do not invent scripts.

## Evidence Recording

For each command include:

- Command and status (`PASS|FAIL|NOT RUN|BLOCKED`).
- Observed summary (e.g., `Test Files 1 passed (1), Tests 9 passed (9)`; or `ECONNREFUSED 127.0.0.1:54329` for blocked integration).
- Relevant warnings/errors (do not hide the known lint warning).
- Reason for `NOT RUN`/`BLOCKED` and whether environment cleanup was performed (e.g., Docker down).

In final task reports, include a table of checks and statuses. For docs-only tasks, list validation performed (link/path checks, `git status`/diff confirming only intended files changed) and do not imply application tests ran if they didn't.

## Test Authoring Rules

- Unit: pure helpers, validation/sanitization/host policy, store behavior, parser (`tests/database-ide.test.ts`).
- Integration: real DB behavior against Docker fixtures only; unique temp object/database names, cleanup, session isolation/cancel/timeout/transactions coverage (`tests/integration/db-integration.test.ts`).
- E2E: Playwright fresh context; preserve accessible labels/ids; one happy-path flow currently.
- Do not weaken/remove safety assertions to obtain green; do not point tests at personal/production databases; do not commit trace artifacts from `test-results/`.

## Honest Reporting Examples

- Good: `npm test — FAIL/partially blocked: unit tests 9 passed; integration failed 9 tests with ECONNREFUSED 127.0.0.1:54329 (Docker services not running).`
- Good: `npm run build — NOT RUN (docs-only task).`
- Bad: `All tests pass` after historical reports or without running integration/E2E.
