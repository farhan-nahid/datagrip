# Test Report Template

Use for verification summaries. Status values: `PASS`, `FAIL`, `NOT RUN`, `BLOCKED`.

## Context

- Date/time:
- Task/branch/commit:
- Environment: OS, Node/Bun versions, Docker availability, whether fixtures started:
- Scope of change:

## Commands and Evidence

| Check | Command | Status | Observed result / reason |
| --- | --- | --- | --- |
| Type check | `npm run typecheck` | | |
| Lint | `npm run lint` | | Note known React Compiler `form.watch` warning in `components/connections/connection-dialog.tsx` if present |
| Unit tests | `npx vitest run tests/database-ide.test.ts` | | Expected 9 tests |
| Integration tests | `npx vitest run tests/integration/db-integration.test.ts` | | Requires Docker fixtures; record ECONNREFUSED/other errors if blocked |
| All Vitest | `npm test` | | Includes integration; don't report PASS if integration blocked |
| Build | `npm run build` | | |
| E2E | `npm run test:e2e` | | Requires PG fixture on 54329 + built server + hardcoded Bun path; record blocker otherwise |
| Docs/link check | (script/manual) | | For docs changes |

## Test Additions / Changes

- Files changed:
- New coverage:

## Fixtures and Cleanup

- Docker services started/stopped:
- Temp databases/tables created/removed:
- Artifacts (`test-results/`): untouched/observed:

## Safety / Security Verification

- Parameterization/identifier quoting reviewed:
- Destructive confirmations / EXPLAIN ANALYZE warning intact:
- Transactions/session ownership/cancel checks:
- Credential persistence/logging:
- Host policy/CSRF/body limit/Zod/sanitize:

## Gaps and Residual Risk

- Unrun/blocked checks and reasons:
- Known limitations relevant (SQLite/MSSQL/MongoDB unsupported, string-only host policy, MySQL metadata parity, unwired preferences, etc.):
- Follow-up work:
