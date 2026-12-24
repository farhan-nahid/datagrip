# Pull Request / Task Completion Template

Copy and fill for changes in this repository. Link rules/instructions referenced; do not claim unexecuted checks.

## Summary

- What changed and why:
- Related docs/instructions: (e.g., [`../project/architecture.md`](../project/architecture.md), [`../instructions/development-workflow.md`](../instructions/development-workflow.md))

## Files Changed

| File | Change |
| --- | --- |
| | |

## Behavior Changes

- Implemented:
- Explicitly unchanged / non-goals:
- Known gaps still present:

## Safety and Security Impact

- Destructive SQL / confirmations:
- Parameterization and identifier quoting:
- Transaction boundaries and session ownership:
- Cancellation / EXPLAIN ANALYZE warning:
- Credential handling/persistence:
- Engine differences (PostgreSQL vs MySQL/MariaDB):
- Host policy/CSRF/body limit/Zod/sanitize:

## Verification Evidence

| Check | Command | Status | Evidence / reason |
| --- | --- | --- | --- |
| Type check | `npm run typecheck` | | |
| Lint | `npm run lint` | | |
| Unit | `npx vitest run tests/database-ide.test.ts` | | |
| Integration | `npx vitest run tests/integration/db-integration.test.ts` | | Docker fixtures required |
| Build | `npm run build` | | |
| E2E | `npm run test:e2e` | | PG fixture + built app + Bun path |

Use `PASS`, `FAIL`, `NOT RUN`, `BLOCKED` only. Historical `PHASE_8_*` results are not current evidence.

## Docs Updated

- `.agents/` docs:
- Root docs (preserve `AGENTS.md` generated blocks):

## Risks and Follow-Up

- Residual risks:
- Follow-up items:
- Reviewer notes:
