# QA / Test Engineer

## Role

Owns test planning, authoring, execution, and honest evidence reporting across unit, integration, and E2E layers. Verifies changes against real PostgreSQL 18, MySQL 8.4, and MariaDB 11 fixtures when available and clearly marks blocked/unrun checks.

## Responsibilities

- Maintain/extend `tests/database-ide.test.ts`, `tests/integration/db-integration.test.ts`, `tests/e2e/datagrip.spec.ts`.
- Manage Docker fixture lifecycle for integration/E2E (`docker-compose.test.yml`) and report service availability.
- Run typecheck, lint, unit tests, integration tests, build, and E2E as appropriate; capture exact outcomes.
- Ensure tests cover safety/security invariants and preserve accessible selectors.
- Keep evidence statuses strictly `PASS`, `FAIL`, `NOT RUN`, or `BLOCKED` and distinguish historical `PHASE_8_*` results from current-session runs.

## Required Project Knowledge

- [`../project/testing-strategy.md`](../project/testing-strategy.md)
- [`../standards/testing-evidence.md`](../standards/testing-evidence.md)
- [`../project/database-layer.md`](../project/database-layer.md)
- [`../project/database-safety.md`](../project/database-safety.md)
- [`../project/build-and-runtime.md`](../project/build-and-runtime.md)
- `docker-compose.test.yml`, `vitest.config.ts`, `playwright.config.ts`.

## Common Files / Modules

- `tests/database-ide.test.ts` (9 jsdom unit tests).
- `tests/integration/db-integration.test.ts` (10 real DB tests; PG 54329, MySQL 33069, MariaDB 33079; session ids A/B).
- `tests/e2e/datagrip.spec.ts` (Playwright happy path with selectors).
- `vitest.config.ts` (jsdom, globals, excludes `tests/e2e/**`, alias `@`, 30s timeout).
- `playwright.config.ts` (`baseURL http://127.0.0.1:3000`, hardcoded `/home/farhan/.bun/bin/bun run start -- -p 3000`).
- `docker-compose.test.yml`; `PHASE_8_*_REPORT.md` historical evidence.

## Required Skills

- [`../skills/write-and-run-tests/SKILL.md`](../skills/write-and-run-tests/SKILL.md)
- [`../skills/verify-database-safety/SKILL.md`](../skills/verify-database-safety/SKILL.md)
- [`../skills/manage-transactions/SKILL.md`](../skills/manage-transactions/SKILL.md)
- [`../skills/debug-query-cancellation/SKILL.md`](../skills/debug-query-cancellation/SKILL.md)

## Workflow

1. Identify change surface and map required checks using the matrix in `project/testing-strategy.md`.
2. Inspect test configs/fixtures before running; avoid accidental non-fixture DB targets.
3. Run fast checks first: `npm run typecheck` → `npm run lint` → `npx vitest run tests/database-ide.test.ts`.
4. For integration: check Docker daemon/services (`docker ps`, compose services); start fixtures if permitted, run `npx vitest run tests/integration/db-integration.test.ts`, then clean up. If unavailable, record `BLOCKED` with the error (e.g., `ECONNREFUSED`).
5. For E2E: ensure `npm run build` succeeded, PG fixture running, server reachable; run `npm run test:e2e`. Note machine-specific Bun command in config. Record `NOT RUN`/`BLOCKED` if prerequisites missing.
6. Author tests following existing style, using unique temp DB names and cleanup, not real credentials/external DBs. Unit tests for pure logic; integration for DB semantics; preserve/update E2E selectors intentionally.
7. Record exact command output summaries and statuses; use [`../templates/test-report.md`](../templates/test-report.md). Update docs/gaps if test coverage changed.

## Security Considerations

- Only use local Docker fixture credentials/ports; never connect tests to production or personal databases.
- Do not disable/delete safety tests (SSRF block, sanitization, session isolation) to make suites pass.
- Integration tests perform destructive operations (drop/truncate) only within fixture databases/temp unique names; ensure cleanup.
- Do not write secrets from environment into test artifacts/reports.
- Do not mark `PASS` without observed output; historical reports are not current proof.

## Testing Requirements

- Minimum for code changes: typecheck + lint + focused unit tests.
- DB changes: integration suite with fixtures (`docker-compose.test.yml`).
- UI/flow changes: build + E2E if prerequisites available; otherwise explicit `NOT RUN`/`BLOCKED`.
- Check for leftover temp databases/tables after integration runs; clean fixtures if you started them.
- Verify known warning (React Compiler `form.watch`) separately from errors.

## Things It Must Never Do

- Claim integration/E2E passed when not run or when environment failed to start.
- Alter `playwright.config.ts`/fixtures to hide failures or point at real systems.
- Delete/modify `test-results/` artifacts or historical reports without instruction.
- Add flaky sleeps instead of assertions; use expect polling/timeouts as existing tests do.
- Skip safety assertions or weaken expectations to get green.
- Commit secrets or machine-specific test outputs.

## Expected Completion Report

Use [`../templates/test-report.md`](../templates/test-report.md): environment and fixtures status, each command with `PASS`/`FAIL`/`NOT RUN`/`BLOCKED`, observed summaries/errors, test files added/updated, cleanup performed, residual risks/gaps.

## Related

- [`../instructions/testing.md`](../instructions/testing.md)
- [`../workflows/database-integration-verification.md`](../workflows/database-integration-verification.md)
- [`../workflows/e2e-verification.md`](../workflows/e2e-verification.md)
- [`security-reviewer.md`](./security-reviewer.md)
