# API Route Changes

Use for any change under `app/api/db/**` or client/store fetch calls to those routes. Reference: [`../project/api-contracts.md`](../project/api-contracts.md), [`../standards/api-security.md`](../standards/api-security.md), skill [`../skills/modify-database-api/SKILL.md`](../skills/modify-database-api/SKILL.md).

## Route Inventory

- `app/api/db/connections/route.ts` — `POST` test/connect/disconnect; `DELETE ?id=` remove config.
- `app/api/db/discover/route.ts` — `POST` metadata/DDL actions.
- `app/api/db/objects/route.ts` — `POST` create/rename/drop/truncate.
- `app/api/db/query/route.ts` — `POST` execute SQL.
- `app/api/db/query/cancel/route.ts` — `POST` cancel by `executionId`.
- `app/api/db/transaction/route.ts` — `POST` begin/commit/rollback.
- `app/api/db/grid-edit/route.ts` — `POST` batch insert/update/delete.

## Required Pattern for Every Route

1. `verifyCsrfOrigin(request)` before reading body/config.
2. `const { sessionId, isNew } = await getOrCreateSessionId()`; attach cookie only where the route already does (connections) or when introducing a route that must establish a session.
3. `await parseJsonWithLimit(request)` then Zod `parse`/`safeParse`. Put shared schemas in `lib/database/api-security.ts`; route-local schemas are acceptable for single-route requests (cancel, transaction, grid-edit).
4. Bounded fields: IDs ≤128, SQL ≤500,000, timeout int 500–300,000, grid ops 1–500, body 2 MB cap. Add new fields with explicit min/max/enums.
5. `getConnectionConfig(connectionId, sessionId)`; return 404 with `{ ok: false, error: "Connection is not active..." }` when missing. Cross-session throws.
6. Call adapter/execution-manager functions; never instantiate drivers or pools directly in routes.
7. Success shape `{ ok: true, ... }`; cancel route returns the cancel result object directly (`{ ok, message }`). Document exceptions in `api-contracts.md`.
8. Catch block returns `NextResponse.json({ ok: false, error: sanitizeDbError(error) }, { status })`. Preserve existing status choices (mostly 400; 404 for inactive connections; 403 on connections DELETE).
9. Do not leak stack traces, configs, passwords, or unsanitized driver errors.

## Changing an Existing Contract

- Update the Zod schema, route, client callers (stores/components), `project/api-contracts.md`, and relevant skills/instructions together.
- Maintain backward compatibility if persisted/local clients might send old shapes; otherwise version/validate clearly.
- If adding a mutating action: gate it in UI with confirmation for destructive/risky operations, and ensure transaction/session rules from [`database-safety.md`](./database-safety.md).
- Destructive operations belong under `/api/db/objects` (or a new, explicit route) and must not bypass confirmations or the Postgres maintenance-database drop guard.
- Grid edit operations must keep PK enforcement for updates/deletes, live-column validation, parameterization, and transaction wrapping.

## Test Expectations

- Unit: Zod schema acceptance/rejection, sanitization, host policy if changed (`tests/database-ide.test.ts`).
- Integration: route-adjacent manager/adapter behavior against Docker fixtures (`tests/integration/db-integration.test.ts`).
- Client: check `{ ok, error }` handling; do not silently ignore failures.
- Report actual run statuses; do not claim end-to-end route tests exist if none were run.

## Never

- Remove CSRF, body limit, Zod validation, session checks, or sanitization to make a call "work".
- Accept raw SQL strings for object names/identifiers without quoting/validation.
- Add an unauthenticated bypass or a route that runs queries from inline config not registered via the session.
- Change status codes/shape without updating client and docs.
- Include real credentials in examples/tests; use the local Docker fixture values only.

## Related

- [`../project/api-contracts.md`](../project/api-contracts.md)
- [`security-and-sessions.md`](./security-and-sessions.md)
- [`../skills/modify-database-api/SKILL.md`](../skills/modify-database-api/SKILL.md)
