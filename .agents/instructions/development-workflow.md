# Development Workflow

Use this instruction for any coding task in this repository. It defines the loop from reading source to reporting results.

## Precedence Reminder

User requirements > verified repository architecture/implementation > [`.agents/AGENTS.md`](../AGENTS.md) > task instructions/skills > general conventions. If a conflict appears, stop and report it instead of guessing.

## Steps

1. **Classify the task** using the routing table in [`../AGENTS.md`](../AGENTS.md) and read the mandatory project docs:
   - Always [`../project/overview.md`](../project/overview.md), [`../project/architecture.md`](../project/architecture.md), [`../project/directory-map.md`](../project/directory-map.md), [`../project/known-gaps.md`](../project/known-gaps.md).
   - Layer-specific docs from `project/` (database, API, state, UI, testing) before touching that layer.
   - Matching `instructions/`, `skills/<name>/SKILL.md`, and `standards/` files.
2. **Inspect the actual files** before planning. Read the component/store/route/adapter and its callers/tests. Do not rely on the generic root `README.md`. Check for existing partial implementations and placeholder toasts.
3. **State scope and safety impact** in your working notes: files to change, whether DB execution/destructive operations/session/transactions are affected, and what you will not change.
4. **Implement in the right layer**:
   - Shared types/DTOs: `types/database.ts`, `lib/database/adapters/database-adapter.ts`.
   - Server config/pooling/security: `lib/database/connection-manager.ts`, `api-security.ts`.
   - Execution/transactions/cancel: `lib/database/execution-manager.ts`.
   - Engine SQL/metadata: `lib/database/adapters/*-adapter.ts`.
   - HTTP contracts: `app/api/db/**/route.ts`.
   - Client state/persistence: `stores/*.ts`.
   - UI: `components/**`, primitives in `components/ui/*`.
   - Helpers: `lib/export.ts`, `lib/sql-formatter.ts`, `lib/database/explain-parser.ts`.
   Follow [`../standards/typescript-react.md`](../standards/typescript-react.md), [`../standards/database-sql-safety.md`](../standards/database-sql-safety.md), [`../standards/api-security.md`](../standards/api-security.md), [`../standards/state-persistence.md`](../standards/state-persistence.md).
5. **Add/adjust tests** in `tests/database-ide.test.ts` (unit) and, when DB behavior changes, `tests/integration/db-integration.test.ts`. Update E2E selectors only if UI labels intentionally change; preserve stable accessible names when possible.
6. **Verify** with the smallest meaningful set from [`testing.md`](./testing.md): `npm run typecheck`, `npm run lint`, focused `npx vitest run ...`, build/E2E if needed. Record actual observed statuses; never assume.
7. **Update documentation** that is now inaccurate: `.agents/project/*`, `.agents/instructions/*`, `.agents/skills/*`, or root `AGENTS.md` only if required (see [`../standards/documentation-and-links.md`](../standards/documentation-and-links.md)). Never overwrite root `AGENTS.md` Next.js generated blocks.
8. **Final report** using [`../templates/test-report.md`](../templates/test-report.md) or [`../templates/pull-request-template.md`](../templates/pull-request-template.md) style: changes, files, safety impact, executed checks with `PASS|FAIL|NOT RUN|BLOCKED`, remaining risks.

## Hard Stops

- Do not invent commands, dependencies, APIs, tables, env vars, or features.
- Do not silently run destructive SQL or bypass parameterization/quoting.
- Do not weaken session ownership, CSRF, host allowlist, or sanitization.
- Do not persist passwords or result payloads to localStorage.
- Do not modify application code for documentation-only requests.
- Do not delete `PHASE_8_*` reports, `test-results/` artifacts, or generated root `AGENTS.md` blocks.

## Related

- [`../workflows/feature-development.md`](../workflows/feature-development.md)
- [`../workflows/bug-fix.md`](../workflows/bug-fix.md)
- [`database-safety.md`](./database-safety.md)
- [`testing.md`](./testing.md)
