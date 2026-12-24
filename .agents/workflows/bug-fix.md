# Workflow: Bug Fix

Disciplined debugging and fix workflow that avoids masking failures or weakening safety checks.

## 1. Reproduce and Characterize

- Restate expected vs actual behavior; identify whether the bug is UI, client state, API route, server manager, adapter, or environment/test.
- Read relevant project docs ([`../project/architecture.md`](../project/architecture.md), layer docs) and inspect actual code paths; do not rely on root `README.md` or assumptions.
- Check known gaps first ([`../project/known-gaps.md`](../project/known-gaps.md)) — some behavior may be an intended partial feature/placeholder, not a regression.
- Capture evidence: error message (sanitized), reproduction steps, relevant test failure output, logs without secrets.

## 2. Localize the Cause

- Trace data flow: UI event → store action → `fetch`/API route → manager/adapter → database or back.
- Check common fault lines:
  - Persistence/hydration: `partialize`/`migrate`, disconnected state, password prompt after reload.
  - Session/ownership: missing `sessionId` causing "Unauthorized" or 404.
  - Validation: Zod bounds, body limit, CSRF origin/host mismatch.
  - SQL/engine: wrong quoting/placeholders, PG vs MySQL/MariaDB differences, multi-statements on MySQL, timeout setup.
  - Async cleanup: stuck `isExecuting`/loading flags, released clients, missing `finally`.
  - UI: stale dialog keys, missing aria-label/selector, unwired preference mistaken for bug in feature.
- Write a failing test where feasible before fixing (unit for logic, integration for DB behavior with fixtures).

## 3. Fix Safely

- Apply minimal fix in the right layer; follow [`../instructions/development-workflow.md`](../instructions/development-workflow.md) and layer instructions.
- Never fix by removing safety checks, bypassing parameterization/session checks, weakening confirmations, disabling tests, or widening schemas arbitrarily.
- If the bug reveals a security issue, follow [`security-review.md`](./security-review.md) and document residual risk.
- Update docs/known gaps if behavior/limits change.

## 4. Verify and Report

- Re-run reproduction; run `npm run typecheck`, `npm run lint`, focused unit tests, integration tests if DB related (Docker fixtures), build/E2E if UI/Next flow.
- Report root cause, fix, files changed, tests added/updated, exact command statuses (`PASS`/`FAIL`/`NOT RUN`/`BLOCKED`) with evidence, and any remaining caveats.

## Related

- [`feature-development.md`](./feature-development.md)
- [`../agents/code-reviewer.md`](../agents/code-reviewer.md)
- [`../agents/qa-test-engineer.md`](../agents/qa-test-engineer.md)
- [`../instructions/testing.md`](../instructions/testing.md)
