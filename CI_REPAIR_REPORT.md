# CI Repair Report

## Executive Summary

This report documents the root-cause diagnosis, code/test/theme/workflow fixes, and verification results for the DataGrip GitHub Actions CI pipeline (`.github/workflows/ci.yml`).

All four database integration failure modes in `tests/integration/database-hardening.test.ts` traced back to a single pool-sizing mismatch introduced when default pool capacity was reduced to `5` (`getPoolConfigDefaults().maxConnections = 5` in `lib/database/connection-manager.ts`), combined with unawaited `expect(...).rejects` promises when an intermediate `await` threw before reaching the assertion.

The Playwright WCAG 2.1 AA `color-contrast` violations traced to three compounding factors: missing `placeholder:opacity-100` on `Input` (causing Firefox's default `0.54` placeholder opacity to drop muted-foreground contrast below 4.5:1), sub-4.5:1 `mutedForeground` / `ideAccent` contrast pairs in several theme definitions in `constants/themes.ts` and `app/globals.css`, and `axe-core` sampling `DialogContent` mid-fade (`duration-100` `fade-in-0` over `bg-black/80` backdrop).

## Root-Cause Analysis

### 1. PostgreSQL Connection Pool Exhaustion (`timeout exceeded when trying to connect`)

- **Location:** `tests/integration/database-hardening.test.ts` (`withHeldPgClients`), `lib/database/connection-manager.ts` (`getPoolConfigDefaults`).
- **Root Cause:** `getPoolConfigDefaults()` sets `maxConnections = 5` (non-serverless) and `connectionTimeoutMillis = 8_000`. `withHeldPgClients()` checked out all `5` connections (`for (let i = 0; i < 5; i++)`) and held them while `executeManagedQuery()` attempted `pool.connect()`, guaranteeing an 8-second pool acquisition timeout.

### 2. MySQL 8.4 & MariaDB 11 Timeout Isolation Failure, Pool Saturation, and Cascade

- **Location:** `tests/integration/database-hardening.test.ts` (`withHeldMysqlConnections`).
- **Root Cause:** `withHeldMysqlConnections()` also checked out all `5` connections from `getMysqlPool()` (`connectionLimit = 5`). Because `mysql2` pools default to `waitForConnections: true` with no queue timeout, `executeManagedQuery()` hung indefinitely on `pool.getConnection()` until Vitest's `30_000` ms `testTimeout` aborted the test. Because `await fn()` never settled, `withHeldMysqlConnections`'s `finally` block did not release the 5 held connections, leaving the pool permanently exhausted for subsequent tests in the same `describe` block.

### 3. MariaDB Cancellation Failure (`Timed out waiting for condition` / `Expected Query cancelled by user, Received Pool is closed`) & Unawaited Async Assertion

- **Location:** `tests/integration/database-hardening.test.ts` (cancellation tests around lines 259, 344, 631, 1029).
- **Root Cause:**
  1. Because the preceding `withHeldMysqlConnections` test left all 5 pool connections held, `executeManagedQuery()` (`slow`) hung in `pool.getConnection()` and never registered in `activeQueries`, causing `waitForActiveQuery(cancelId)` to time out after 3,000 ms.
  2. `const slowRejected = expect(slow).rejects.toThrow(/Query cancelled by user/)` was created before `await waitForActiveQuery(cancelId)` and only awaited afterward. When `waitForActiveQuery()` threw, `slowRejected` remained unawaited while the test exited.
  3. `afterAll` then called `removeConnectionConfig()` -> `closePoolsForConnection()` -> `pool.end()`, causing the pending `slow` promise to reject with `Pool is closed`, which triggered the unawaited `slowRejected` assertion failure.

### 4. Playwright Accessibility `color-contrast` Violations

- **Location:** `components/ui/input.tsx`, `components/ui/select.tsx`, `constants/themes.ts`, `app/globals.css`, `tests/e2e/accessibility.spec.ts`.
- **Root Cause:**
  1. `Input` used `placeholder:text-muted-foreground` without `placeholder:opacity-100`; Firefox applies `opacity: 0.54` to `::placeholder` by default, dropping contrast below 4.5:1.
  2. Several themes in `constants/themes.ts` (`light`, `dracula`, `nord`, `one-dark`, `github-dark`, `github-light`, `monokai`, `solarized-dark`, `solarized-light`) and `:root` in `app/globals.css` had `mutedForeground` or white-on-`ideAccent` ratios below WCAG 2.1 AA 4.5:1.
  3. `tests/e2e/accessibility.spec.ts` ran `axe-core` immediately after `toBeVisible()` on the dialog title, which can match during `DialogContent`'s `duration-100` `fade-in-0` animation over `bg-black/80` (`DialogOverlay`), producing blended mid-animation colors (`#212325`, `#1d1e20`, `#71757c`, `#56575a`).

## Fixes Implemented

1. **Pool-Aware Held-Client Helpers (`tests/integration/database-hardening.test.ts`):**
   - Updated `withHeldPgClients` and `withHeldMysqlConnections` to hold `Math.max(0, getPoolConfigDefaults().maxConnections - 1)` connections, forcing reuse of the single remaining pooled connection without exhausting the pool.
2. **Safe Async Rejection Handling (`tests/integration/database-hardening.test.ts`):**
   - Wrapped all four `expect(...).rejects.toThrow(/Query cancelled by user/)` blocks in `try / finally` so if an intermediate `await` (such as `waitForActiveQuery`) fails, the active query is cancelled and the `rejects` promise is always awaited before the test exits.
3. **WCAG 2.1 AA Contrast & Placeholder Fixes (`app/globals.css`, `constants/themes.ts`, `components/ui/input.tsx`, `components/ui/select.tsx`, `tests/e2e/accessibility.spec.ts`):**
   - Added `placeholder:opacity-100` to `Input` and `data-placeholder:opacity-100` to `SelectTrigger`.
   - Adjusted `mutedForeground` and `ideAccent` across all 10 themes in `constants/themes.ts` and `:root` in `app/globals.css` so every `foreground`, `mutedForeground`, and `#ffffff` on `ideAccent` combination meets `>= 4.5:1` WCAG 2.1 AA contrast while preserving each theme's palette.
   - Added `await expect(page.getByRole("dialog")).toHaveCSS("opacity", "1")` in `tests/e2e/accessibility.spec.ts` so `axe-core` inspects the settled dialog rather than a mid-fade frame.
4. **GitHub Actions CI & Playwright Config (`.github/workflows/ci.yml`, `playwright.config.ts`):**
   - Enabled `["html", { open: "never" }]` reporter and `screenshot: "only-on-failure"` in `playwright.config.ts` so `playwright-report/` and failure screenshots are actually generated for artifact upload.
   - Added `actions/cache@v5` for `~/.bun/install/cache` keyed on `bun.lock` across all jobs.
   - Upgraded GitHub Actions (`actions/checkout@v6`, `actions/cache@v5`, `actions/upload-artifact@v7`, `actions/download-artifact@v8`) to Node.js 24-native versions to eliminate Node.js 20 deprecation warnings.
   - Added `needs: [quality]` for `build` and `integration`, and `needs: [quality, build]` for `e2e` (reusing the `.next` build artifact via `actions/upload-artifact@v7` / `actions/download-artifact@v8`).
   - Added explicit `timeout-minutes` to all jobs (`10`, `15`, `25`), TCP healthcheck targets (`127.0.0.1`), `DATAGRIP_DEPLOYMENT_MODE: "single-instance"` in `e2e`, and separate uploads for `playwright-report` (`if: always()`) and `test-results` (`if: failure()`).
5. **Pre-Hydration CSS Accent & Race Rejection Guards (`app/globals.css`, `tests/integration/database-hardening.test.ts`):**
   - Aligned `--ide-accent` and `--sidebar-primary` in `:root` and `.dark` of `app/globals.css` from `#3574f0` (4.19:1 against `#ffffff`) to `#2563eb` (5.17:1 against `#ffffff`), matching `constants/themes.ts`.
   - Attached `.catch(() => {})` on concurrent/race query promises in `tests/integration/database-hardening.test.ts` before `await waitForActiveQuery(...)` so an early timeout/rejection cannot surface as an unhandled promise rejection.

## Files Modified

- `tests/integration/database-hardening.test.ts`
- `constants/themes.ts`
- `app/globals.css`
- `components/ui/input.tsx`
- `components/ui/select.tsx`
- `tests/e2e/accessibility.spec.ts`
- `playwright.config.ts`
- `.github/workflows/ci.yml`
- `CI_REPAIR_REPORT.md` (added)

## Test Execution Results

| Check / Suite | Status | Notes |
| --- | --- | --- |
| `bun run lint` (`biome check .`) | `PASS` | 95 files checked, 0 errors |
| `bun run typecheck` (`tsc --noEmit`) | `PASS` | 0 TypeScript errors |
| `bun run test:unit` (`vitest run tests/database-ide.test.ts`) | `PASS` | 27/27 tests passed |
| `bun run build` (`next build`) | `PASS` | Production build succeeded |
| `.github/workflows/ci.yml` YAML validation (`yaml.safe_load`) | `PASS` | Valid YAML syntax |
| Theme WCAG 2.1 AA contrast audit script | `PASS` | All 10 themes `>= 4.5:1` across tested foreground/background pairs |
| Playwright Chromium a11y (no-DB specs: empty shell, connection dialog) | `PASS` | 2/2 passed (3x repeat: 6/6 passed) |
| Playwright Firefox a11y | `BLOCKED` | Sandbox `CanCreateUserNamespace() clone() failure: ENOSYS` |
| Playwright WebKit a11y | `BLOCKED` | Host missing `libavif16` and `libmanette-0.2-0` |
| `bun run test:integration` (PostgreSQL 18, MySQL 8.4, MariaDB 11) | `BLOCKED` | Docker daemon not running in local environment (`/var/run/docker.sock` unavailable) |
| Playwright DB-dependent E2E specs | `BLOCKED` | Docker daemon not running in local environment |
| `bun run audit` | `BLOCKED` | Sandbox network disabled (`DNSResolveFailed` to `registry.npmjs.org`) |

## Security Improvements

- Preserved all CSRF, session ownership, host-policy SSRF, and parameterized SQL protections without weakening any validation.
- Maintained least-privilege `permissions: contents: read` in `.github/workflows/ci.yml` and added `timeout-minutes` bounds on every CI job.
- Kept dependency auditing (`bun run audit`) as an active, non-bypassed CI gate.

## Remaining Risks

- Database integration tests (`PostgreSQL 18`, `MySQL 8.4`, `MariaDB 11`), full cross-browser Playwright E2E (`Firefox`, `WebKit`), and `bun audit` could not be executed locally due to missing Docker daemon, browser OS/namespace dependencies, and sandboxed network access; they must be verified by the GitHub Actions CI run on push.
