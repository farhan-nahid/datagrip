# CI Repair Report

## Executive Summary

This report documents the root-cause diagnosis, code/test/workflow fixes, and verification results for the DataGrip GitHub Actions CI pipeline (`.github/workflows/ci.yml`), including the Run #7 failures on commit `2fde06d` (`51595256093`).

Three distinct root causes were identified and fixed:
1. **MySQL 8.4 & MariaDB 11 Timeout Isolation Regression (`lib/database/execution-manager.ts`, `app/api/db/query/route.ts`):** `executeManagedQuery()` unconditionally applied `resolveQueryTimeoutMs(timeoutMs)` (default `30_000` ms) even when `timeoutMs` was `undefined`, overwriting `max_execution_time` / `max_statement_time` to `30000` / `30` before `SELECT @@SESSION.<timeoutVar>` queries and making the base-timeout restore branch in `runOnPinnedTransaction()` unreachable.
2. **MySQL 8.4 & MariaDB 11 Transaction Hardening >30s Timeout (`tests/integration/database-hardening.test.ts`):** When the timeout assertion threw inside `supports ownership-safe rollback/commit, timeout isolation in transactions, and connection loss cleanup`, the active transaction (`tx1`) was not rolled back before `finally` executed `DROP TABLE IF EXISTS ...`, causing `DROP TABLE` to block on the uncommitted transaction's metadata lock until Vitest's 30-second test timeout aborted the test.
3. **Missing `.next` Build Artifact (`No files were found with the provided path: .next`):** `actions/upload-artifact` defaults `include-hidden-files` to `false`, so `path: .next` skipped the hidden `.next` directory and produced no `next-build` artifact for the `e2e` job.

## Root-Cause Analysis

### 1. MySQL 8.4 & MariaDB 11 Timeout Restoration Assertion Failures

- **Location:** `lib/database/execution-manager.ts` (`executeManagedQuery`, `runOnPinnedTransaction`), `app/api/db/query/route.ts`.
- **Root Cause:**
  - Commit `dc7f616` introduced `const effectiveTimeoutMs = resolveQueryTimeoutMs(timeoutMs)` inside `executeManagedQuery()`, which returned `30_000` whenever `timeoutMs` was `undefined`.
  - Unlike PostgreSQL (where `getPgPool` sets `statement_timeout: 30_000` at the pool level so the base setting is `"30s"`), MySQL 8.4 (`max_execution_time`) and MariaDB 11 (`max_statement_time`) default to `0` on pool connections.
  - Because `executeManagedQuery()` always ran `SET SESSION max_execution_time = 30000` / `SET SESSION max_statement_time = 30.000` before executing any query, `SELECT @@SESSION.<timeoutVar>` returned `30000` / `30` instead of `0`, and `runOnPinnedTransaction()`'s `else if (tx.baseMysqlTimeout !== undefined)` restore branch became dead code.

### 2. MySQL 8.4 & MariaDB 11 Transaction Hardening >30s Hang

- **Location:** `tests/integration/database-hardening.test.ts` (`supports ownership-safe rollback/commit, timeout isolation in transactions, and connection loss cleanup`).
- **Root Cause:**
  - When `expect(Number(setting.rows[0].v)).toBe(0)` failed inside `tx1`, `tx1` remained open with an uncommitted `INSERT` on `p9_tx_mysql` / `p9_tx_mariadb`.
  - The test's `finally` block immediately ran `DROP TABLE IF EXISTS p9_tx_mysql` / `p9_tx_mariadb` without rolling back `tx1` first, causing `DROP TABLE` to wait indefinitely on the transaction's metadata lock until Vitest's 30-second timeout fired.

### 3. Missing `.next` Build Artifact & Node.js 20 Deprecation Warnings

- **Location:** `.github/workflows/ci.yml` (`build` and `e2e` jobs).
- **Root Cause:**
  - `actions/upload-artifact` sets `include-hidden-files: false` by default, so `path: .next` matched zero files and skipped uploading `next-build`, causing `actions/download-artifact` in `e2e` to fail with `Artifact not found for name: next-build`.
  - Workflow actions were pinned to `@v4` (`actions/checkout@v4`, `actions/cache@v4`, `actions/upload-artifact@v4`, `actions/download-artifact@v4`), which run on Node.js 20 and trigger deprecation warnings.

### 4. Earlier Fixes Preserved from `2fde06d`

- **Pool-Aware Held-Client Helpers (`tests/integration/database-hardening.test.ts`):** `withHeldPgClients` and `withHeldMysqlConnections` hold `maxConnections - 1` connections instead of exhausting the 5-connection pool.
- **WCAG 2.1 AA Contrast & Placeholder Fixes (`constants/themes.ts`, `app/globals.css`, `components/ui/input.tsx`, `components/ui/select.tsx`, `tests/e2e/accessibility.spec.ts`):** `placeholder:opacity-100`, `data-placeholder:opacity-100`, >= 4.5:1 theme contrast pairs, and waiting for dialog `opacity: 1` before `axe-core` analysis.

## Fixes Implemented

1. **Preserve Base Session Timeouts & Keep API Safety Cap (`lib/database/execution-manager.ts`, `app/api/db/query/route.ts`):**
   - Updated `executeManagedQuery()` to only compute/apply `effectiveTimeoutMs` when `timeoutMs !== undefined`, preserving the connection's base timeout (`0` for MySQL/MariaDB, `30s` for PostgreSQL) and re-enabling `runOnPinnedTransaction()`'s base-timeout restoration branch when `timeoutMs` is omitted.
   - Updated `POST /api/db/query` (`app/api/db/query/route.ts`) to pass `timeoutMs: resolveQueryTimeoutMs(body.timeoutMs)` so all HTTP API queries continue to receive the 30-second default and serverless 55-second cap.
2. **Deterministic Transaction Rollback & Unhandled-Rejection Guards (`tests/integration/database-hardening.test.ts`):**
   - Tracked `tx1`, `tx2`, and `tx3` in `txIds` and rolled back any active transactions in `finally` before executing `DROP TABLE IF EXISTS ${table}` so metadata locks cannot stall cleanup.
   - Attached `.catch(() => {})` on concurrent/race query promises before `await waitForActiveQuery(...)` so early timeouts/rejections cannot surface as unhandled promise rejections.
3. **Fix `.next` Artifact Transfer & Upgrade Actions to Node.js 24 (`.github/workflows/ci.yml`):**
   - Added `include-hidden-files: true` and `if-no-files-found: error` to `Upload Next.js build artifact` so `.next` is uploaded and any missing build output fails loudly.
   - Upgraded `actions/checkout@v6`, `actions/cache@v5`, `actions/upload-artifact@v7`, and `actions/download-artifact@v8` for Node.js 24 compatibility.
4. **Pre-Hydration CSS Accent Alignment (`app/globals.css`):**
   - Aligned `--ide-accent` and `--sidebar-primary` in `:root` and `.dark` to `#2563eb` (5.17:1 against `#ffffff`), matching `constants/themes.ts`.

## Files Modified

- `lib/database/execution-manager.ts`
- `app/api/db/query/route.ts`
- `tests/integration/database-hardening.test.ts`
- `.github/workflows/ci.yml`
- `app/globals.css`
- `CI_REPAIR_REPORT.md`

## Test Execution Results

| Check / Suite | Status | Notes |
| --- | --- | --- |
| `python3 -c 'import yaml; yaml.safe_load(open(".github/workflows/ci.yml"))'` | `PASS` | Valid YAML syntax |
| `bun run lint` (`biome check .`) | `PASS` | 95 files checked, 0 errors |
| `bun run typecheck` (`tsc --noEmit`) | `PASS` | 0 TypeScript errors |
| `bun run test:unit` (`vitest run tests/database-ide.test.ts`) | `PASS` | 27/27 tests passed |
| `bun run build` (`next build`) | `PASS` | Production build succeeded; `.next/BUILD_ID` verified |
| Playwright Chromium a11y (`empty IDE shell`, `connection dialog`, production `next start`) | `PASS` | 2/2 passed |
| Playwright Firefox & WebKit a11y | `BLOCKED` | Sandbox `CanCreateUserNamespace() clone() failure: ENOSYS` (Firefox); missing `libavif16` / `libmanette-0.2-0` (WebKit) |
| `bun run test:integration` (PostgreSQL 18, MySQL 8.4, MariaDB 11) | `NOT RUN` | Docker daemon is not running in this local environment |
| Playwright DB-dependent E2E specs | `NOT RUN` | Docker daemon is not running in this local environment |
| `bun run audit` | `BLOCKED` | Sandbox network disabled (`DNSResolveFailed` to `registry.npmjs.org`) |

## Remaining Known Issues

- Full live-database integration tests (`PostgreSQL 18`, `MySQL 8.4`, `MariaDB 11`), cross-browser Playwright E2E (`Firefox`, `WebKit`), and `bun run audit` could not be executed locally due to the stopped Docker daemon, missing browser OS/namespace support, and offline sandbox; they must be verified by the GitHub Actions CI run on push.
