# Workflow: E2E Verification

Run and maintain the Playwright end-to-end check for this IDE against a built app and PostgreSQL fixture, with honest reporting when prerequisites are absent.

## Prerequisites

- PostgreSQL fixture (`pg` service in `docker-compose.test.yml`, `postgres:18-alpine`) running at `127.0.0.1:54329` with `dg_main` / `dg_test` / `dg_test_password`.
- Production build completed: `npm run build`.
- App served at `http://127.0.0.1:3000`. `playwright.config.ts` has `webServer.command` hardcoded to `/home/farhan/.bun/bin/bun run start -- -p 3000` with `reuseExistingServer: true`; this path is machine-specific. In this environment Bun was present at that path; on another machine adapt only if task permits.
- Fresh browser state (Playwright uses a fresh context, so localStorage is empty for the first assertion).

## Steps

1. Verify Docker fixture status and build output. If prerequisites cannot be satisfied, record E2E as `BLOCKED`/`NOT RUN` with exact reason; do not claim pass.
2. Optionally start PostgreSQL fixture (`docker compose -f docker-compose.test.yml up -d postgres-test` or service name from compose). Confirm port 54329 accepting connections.
3. Run `npm run build`.
4. Run `npm run test:e2e` (or headed/UI: `npm run test:e2e:headed`, `npm run test:e2e:ui`; report via `npm run test:e2e:report`). Ensure port 3000 is free or a matching built server is already running.
5. What the spec expects (`tests/e2e/datagrip.spec.ts`):
   - Initial text `No database connections`.
   - Click button `Add Data Source` → text `New Data Source Connection`.
   - Fill `#conn-name` = `E2E PostgreSQL 18`, `#conn-host` = `127.0.0.1`, `#conn-port` = `54329`, `#conn-db` = `dg_main`, `#conn-user` = `dg_test`, `#conn-pass` = `dg_test_password`.
   - Click `Connect & Discover`; see connection name and `dg_main`.
   - Click button role `Manage Databases`; see `Manage Databases — E2E PostgreSQL 18` and `Default`; click `Apply`.
   - Click `button[title='Increase Editor Font Size']`; see `14px`.
   - Click `getByTitle("Select Theme")` → click text `Dracula`.
   - Reload; verify connection name, `14px`, `Dracula` persisting.
6. Diagnose failures by category: missing accessible name/selector (UI regression), connection/discovery failure (API/session/host policy/fixture), persistence issue (preferences/connections store partialize), webServer path/port/build issue (environment).
7. If selectors change intentionally, update spec and `.agents/` docs together; preserve user-facing labels where possible.
8. Record exact command statuses (`PASS`/`FAIL`/`NOT RUN`/`BLOCKED`), output summary, artifacts location (e.g., `test-results/`, do not commit/modify artifacts), and fixture cleanup. Historical `PHASE_8_E2E_REPORT.md` is not current evidence.

## Related

- [`database-integration-verification.md`](./database-integration-verification.md)
- [`release-readiness.md`](./release-readiness.md)
- [`../project/testing-strategy.md`](../project/testing-strategy.md)
- [`../skills/write-and-run-tests/SKILL.md`](../skills/write-and-run-tests/SKILL.md)
