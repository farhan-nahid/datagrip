---
name: write-and-run-tests
description: Write and execute unit, Vitest integration, and Playwright E2E tests in this repo, including Docker fixtures and honest PASS/FAIL/NOT RUN/BLOCKED reporting.
---

# Write and Run Tests

## Purpose

Standardize how tests are authored and executed across unit, integration, and E2E layers, including fixture setup, commands, selector expectations, and evidence reporting.

## When to Use

- Any code change needing verification; adding tests for a fix/feature; preparing a release report.
- Debugging failing Vitest/Playwright/typecheck/lint results.

## Required Context

- [`../project/testing-strategy.md`](../../project/testing-strategy.md), [`../standards/testing-evidence.md`](../../standards/testing-evidence.md), [`../project/build-and-runtime.md`](../../project/build-and-runtime.md), [`../templates/test-report.md`](../../templates/test-report.md).
- `tests/database-ide.test.ts`, `tests/integration/db-integration.test.ts`, `tests/e2e/datagrip.spec.ts`, `vitest.config.ts`, `playwright.config.ts`, `docker-compose.test.yml`.

## Project Architecture

Unit tests (`tests/database-ide.test.ts`, 9 tests) run in Vitest jsdom with globals, `@` alias, 30s timeout; they test quoting, schemas, SSRF host policy, sanitization, EXPLAIN parser, and stores. `vitest.config.ts` excludes only `tests/e2e/**`, so `npm test` / `vitest run` also loads integration tests. Integration tests (10) connect to Docker fixtures: PostgreSQL 18 `127.0.0.1:54329` (`dg_test`/`dg_test_password`/`dg_main`), MySQL 8.4 `127.0.0.1:33069`, MariaDB 11 `127.0.0.1:33079` (root `dg_root_password`). E2E (`tests/e2e/datagrip.spec.ts`) is one Playwright happy path using `http://127.0.0.1:3000`, a webServer command hardcoded to `/home/farhan/.bun/bin/bun run start -- -p 3000`, and `reuseExistingServer: true`; it expects the PG fixture and specific labels/ids.

## Step-by-Step Workflow

1. Map changed surface to test layers using the verification matrix in `testing-strategy.md`.
2. Run fast baseline: `npm run typecheck`, `npm run lint`, then focused unit `npx vitest run tests/database-ide.test.ts`. Capture output summary.
3. If DB layer changed: check Docker (`docker ps`); start `docker compose -f docker-compose.test.yml up -d` if available; run `npx vitest run tests/integration/db-integration.test.ts`; clean up containers if you started them. If unavailable, record `BLOCKED` with error (e.g., `ECONNREFUSED`).
4. If UI/Next changed: `npm run build`; if PG fixture + built server possible run `npm run test:e2e` (headed/ui variants when requested). Otherwise record `NOT RUN`/`BLOCKED`.
5. When authoring tests: follow existing imports/style; use uniquely named temp DBs/objects in integration tests and clean up; use explicit `expect` assertions/polling (no arbitrary sleeps); avoid real credentials/external systems; preserve E2E selectors unless intentionally updating tests + docs.
6. Record every command/status (`PASS`/`FAIL`/`NOT RUN`/`BLOCKED`) and observed details; do not claim historical `PHASE_8_*` results as current.
7. Update docs/gaps if coverage or fixture instructions change.

## Implementation Rules

- Do not invent npm scripts; there is no `test:integration`.
- Keep `tests/e2e/**` excluded in `vitest.config.ts`; E2E uses Playwright.
- Known lint warning: React Compiler `form.watch` in `components/connections/connection-dialog.tsx` — report as existing warning, not error.
- Playwright server path is machine-specific; flag it rather than silently changing config unless task asks.
- Tests should not depend on execution order; integration `beforeAll` registers sessions/configs and cleans up in `afterAll`.
- For store tests, isolate localStorage/store state to avoid cross-test contamination.

## Security Considerations

- Use only local fixture databases/credentials; never point tests at production or personal databases.
- Destructive fixture operations (drop/truncate temp tables) must target unique temp names and clean up; don't run destructive tests against non-fixture configs.
- Do not disable/skip security assertions (SSRF block, sanitization, session isolation, cancel ownership) to make suites pass.
- Do not paste secrets/tokens into reports or test files beyond repo fixture credentials.

## Testing Requirements

- Code change: typecheck + lint + relevant unit tests at minimum.
- DB/API change: integration suite with Docker fixtures; honestly mark blocked/unrun.
- UI/flow change: build + E2E where prerequisites allow.
- Use [`../templates/test-report.md`](../../templates/test-report.md) for structured reporting.

## Common Mistakes

- Running `npm test` and claiming all pass while integration tests fail due to missing Docker.
- Citing `PHASE_8_E2E_REPORT.md` results as if just executed.
- Adding/altering selectors without updating `datagrip.spec.ts`/docs.
- Using `sleep` instead of expectations; leaving temp databases/tables behind.
- Modifying `playwright.config.ts` or fixture compose file to hide environment failures.
- Weak assertions that mirror implementation bugs or skip negative/security cases.

## Completion Checklist

- [ ] Required layers identified and commands executed or explicitly `NOT RUN`/`BLOCKED`.
- [ ] Exact statuses and output summaries recorded (no unverified PASS).
- [ ] Tests added/updated with cleanup and no real secrets.
- [ ] Fixtures stopped/cleaned if started; docs/templates updated.

## Related Instructions

- [`../instructions/testing.md`](../../instructions/testing.md)
- [`../instructions/typecheck-lint-format.md`](../../instructions/typecheck-lint-format.md)
- [`../standards/testing-evidence.md`](../../standards/testing-evidence.md)
