---
name: modify-database-api
description: Add or change a Next.js /api/db route or client↔server contract with CSRF, session ownership, Zod bounds, sanitized errors, and matching docs/tests.
---

# Modify Database API

## Purpose

Guide changes to route handlers under `app/api/db/**` and their client callers safely, preserving the established request pipeline and response contract.

## When to Use

- Adding an action/field to an existing API route, creating a new DB API route, or changing its response/status behavior.
- Updating client fetch code in stores/dialogs to match API schema changes.

## Required Context

- [`../project/api-contracts.md`](../../project/api-contracts.md), [`../project/database-layer.md`](../../project/database-layer.md), [`../project/database-safety.md`](../../project/database-safety.md), [`../project/state-management.md`](../../project/state-management.md).
- [`../instructions/api-route-changes.md`](../../instructions/api-route-changes.md), [`../standards/api-security.md`](../../standards/api-security.md).
- `app/api/db/**/route.ts`, `lib/database/api-security.ts`, `lib/database/connection-manager.ts`, `lib/database/execution-manager.ts`, client callers.

## Project Architecture

Existing routes: `connections` (POST test/connect/disconnect, DELETE), `discover` (POST actions databases/schemas/schemaObjects/columns/properties/ddl), `objects` (POST create/rename/drop/truncate), `query` (POST), `query/cancel` (POST), `transaction` (POST begin/commit/rollback), `grid-edit` (POST batch ops). Every route runs `verifyCsrfOrigin` → `getOrCreateSessionId` → `parseJsonWithLimit` (2 MB) → Zod parse → `getConnectionConfig(connectionId, sessionId)` (throws on cross-session, 404 if missing) → adapter/manager operation → `{ ok: true, ... }` or errors via `sanitizeDbError` (`{ ok: false, error }`). Shared schemas live in `api-security.ts`; route-local schemas exist for cancel/transaction/grid-edit. Client stores fetch these paths and check `res.ok` + `{ ok, error }`.

## Step-by-Step Workflow

1. Read the target route and all client callers; check current schema, status codes, response fields in `project/api-contracts.md`.
2. Update/create Zod schemas with explicit types, enums/discriminated unions, min/max bounds. Keep existing field names/optionality compatible where possible.
3. Implement route using the full security pipeline; use connection-manager/adapters/execution-manager only. Choose status codes consistent with existing conventions (400 validation/errors, 404 inactive connection, 403 connections DELETE, 400 grid PK).
4. Ensure writes are safe: grid-edit PK/column checks, transaction wrapping, parameterized values, quoted identifiers; destructive operations require existing UI confirmations and guards.
5. Update client fetch callers and stores (error message handling, loading flags, toast/message updates); update persistence if response changes stored shape.
6. Update docs (`project/api-contracts.md`, this skill/instructions) and tests (unit schema/sanitize; integration manager/adapter behavior with Docker fixtures; preserve E2E selectors if UI touched).
7. Run typecheck, lint, relevant unit/integration tests; record honest statuses; if integration needs Docker and it's unavailable, mark `BLOCKED`.

## Implementation Rules

- Do not skip `verifyCsrfOrigin`, `getOrCreateSessionId`, `parseJsonWithLimit`, Zod parsing, session-owned config lookup, or error sanitization.
- Do not accept connection configs inline for query execution; registration only through `/api/db/connections`.
- Never instantiate drivers/pools in routes; go through connection/execution managers.
- Keep cancel response shape exception (`{ ok, message }` directly) and transaction/actions discriminated unions intact.
- Preserve connection config cookie attachment only where existing (connections POST), or replicate carefully for routes that may create sessions.

## Security Considerations

- Never log request bodies/configs; never leak credentials in errors; use `sanitizeDbError`.
- Keep host policy call on connect/test; remember limitation (string-only, no DNS/IP range resolution) and don't overstate SSRF safety.
- Keep Metadata host block and production allowlist behavior; do not introduce bypasses.
- For new destructive action, require UI confirmation and maintenance-database guard where applicable; never add silent destructive endpoints.
- Body limit and field bounds (SQL ≤500k, timeout 500–300000, grid ops ≤500, IDs ≤128) must remain.

## Testing Requirements

- Unit tests: schemas/validation/sanitization in `tests/database-ide.test.ts`.
- Integration tests: exercise managers/adapters against PG/MySQL/MariaDB fixtures via `tests/integration/db-integration.test.ts` when DB behavior changes; report `BLOCKED` if Docker unavailable.
- Typecheck/lint. E2E only when UI flows affected and prerequisites satisfied.
- Do not claim route-level E2E exists if not run.

## Common Mistakes

- Returning raw `error.message` or 200 `{ ok:true }` on failure.
- Forgetting `sessionId` in `getConnectionConfig` or using a config without ownership check.
- Changing response shape/status without updating client and `api-contracts.md`.
- Adding unbounded fields or raw SQL/identifier interpolation.
- Creating a new pool/driver instance inside a route.
- Reporting `npm test` passed while integration tests fail/blocked.

## Completion Checklist

- [ ] Route pipeline complete: CSRF, session, body limit, Zod, ownership, sanitize.
- [ ] Client callers/docs updated consistently; status/response conventions kept.
- [ ] Writes safe (params/quotes/transactions/PK/destructive confirmation).
- [ ] Tests added/updated and commands run with honest statuses; limitations noted.

## Related Instructions

- [`../instructions/api-route-changes.md`](../../instructions/api-route-changes.md)
- [`../instructions/security-and-sessions.md`](../../instructions/security-and-sessions.md)
- [`../instructions/database-safety.md`](../../instructions/database-safety.md)
- [`../project/api-contracts.md`](../../project/api-contracts.md)
