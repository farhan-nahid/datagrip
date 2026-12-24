# Phase 9 Security Report

**Date:** 2026-12-24
**Scope:** CSRF/origin hardening, DNS-resolved host policy and SSRF/rebinding protection, credential/error sanitization, session isolation, grid-edit validation/atomicity, and deployment topology enforcement.

## Verdict

All executed security checks below **PASS**. No test in this report was failed, skipped, or unexecuted. See [Remaining Risks and Limitations](#remaining-risks-and-limitations) for controls that are not covered by automated tests or are inherent limitations.

## Implementation Summary

| Control | Implementation | Source files |
| --- | --- | --- |
| Strict CSRF/origin validation | Requires valid `Host` and non-missing, non-`null` same-scheme/same-host `Origin`; rejects malformed, credentialed, path/query/hash-bearing origins, cross-origin/cross-scheme, invalid `Sec-Fetch-Site` values, and invalid/comma-separated Host. Applied to all DB mutation routes. | `lib/database/api-security.ts`, `app/api/db/**/route.ts` |
| Request body hardening | `parseJsonWithLimit` validates `Content-Length`, enforces a 2 MB UTF-8 byte limit before parsing, rejects empty bodies, and maps invalid JSON errors. Zod schemas bound strings, ports, timeouts, operations, and bodies. | `lib/database/api-security.ts` |
| Host/IP validation and DNS rebinding protection | Parses IPv4/IPv6, unwraps IPv4-mapped IPv6, classifies blocked CIDRs, validates every DNS answer, rejects mixed public/private answers, returns a pinned validated address/family, and always blocks cloud metadata endpoints even when allowlisted. | `lib/database/host-policy.ts`, `lib/database/api-security.ts`, `lib/database/connection-manager.ts`, `app/api/db/connections/route.ts` |
| Pinned connections and TLS | Pools connect to `resolvedAddress` instead of re-resolving hostnames; TLS keeps `servername: config.host` for hostname validation/SNI. | `lib/database/connection-manager.ts`, `lib/database/adapters/database-adapter.ts` |
| Session isolation | Every connection, discovery, object, query, cancel, transaction, and grid-edit route resolves config/transaction/active query with session ownership checks. Cross-session access returns 403 via `getApiErrorStatus`. | `lib/database/api-security.ts`, `lib/database/connection-manager.ts`, `lib/database/execution-manager.ts`, `app/api/db/**/route.ts` |
| Error sanitization | `sanitizeDbError` redacts URL credentials (`scheme://***:***@`) and `password=` values; API errors use sanitized messages. | `lib/database/api-security.ts` |
| Grid-edit integrity | Rejects invalid columns, non-PK/missing/nil PK fields for updates/deletes, no-PK tables for updates/deletes, empty changes/values, and >1-row mutations; parameterizes values and quotes identifiers; atomic batch rollback; stale detection returns 409. | `app/api/db/grid-edit/route.ts` |
| Deployment topology | `assertSupportedDeploymentTopology()` fails closed with HTTP 503 when `DATAGRIP_DEPLOYMENT_MODE` is not `single`/`single-instance`; state is process-local and single-instance only. | `lib/database/deployment.ts`, `lib/database/api-security.ts` |
| Timeout/cancel truthfulness | PG timeout vs user cancel distinguished by SQLSTATE/message; cancel failures and races reported truthfully; pooled connection settings restored/destroyed on loss. | `lib/database/execution-manager.ts` |

## Automated Test Results

### Unit / security tests — `tests/database-ide.test.ts`

Executed with `bun run test` (Vitest). All tests in this file passed; the 19 total tests are listed in [integration-testing.md](../testing/integration-testing.md#unit-regression-suite). Security-relevant tests:

| ID | Test | Purpose | Expected | Actual | Status | Source |
| --- | --- | --- | --- | --- | --- | --- |
| SEC-01 | `escapes PostgreSQL identifiers safely` | Prevent SQL injection through identifiers. | Double quotes embedded in `"..."`. | `quotePgIdent('bad"name')` → `"bad""name"`; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/adapters/database-adapter.ts` |
| SEC-02 | `escapes MySQL identifiers safely` | Prevent SQL injection through backticks. | Doubles embedded backticks. | `quoteMysqlIdent("bad`name")` → `` `bad``name` ``; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/adapters/database-adapter.ts` |
| SEC-03 | `validates connection payloads and rejects empty host/name` | Bound and validate registration payloads. | Valid payload parses; empty name/host rejected. | Valid returned success; empty returned failure; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/api-security.ts` |
| SEC-04 | `rejects empty SQL queries in queryRequestSchema` | Reject empty query execution payload. | Empty SQL fails parsing. | `success === false`; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/api-security.ts` |
| SEC-05 | `blocks cloud metadata SSRF hosts` | Block metadata literals and unallowlisted localhost. | `169.254.169.254`, `metadata.google.internal`, `localhost` throw. | All threw; localhost error matched `/loopback/i`; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/host-policy.ts` |
| SEC-06 | `sanitizes credentials from error messages` | Do not leak passwords in API errors. | Secret removed, sanitized URL retained. | `s3cr3t` absent; `postgresql://***:***@...` present; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/api-security.ts` |
| SEC-07 | `accepts same-origin browser mutation requests` | Ensure legitimate browser mutations are permitted. | Same-origin request and `Sec-Fetch-Site: same-origin` do not throw. | Both accepted; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/api-security.ts` |
| SEC-08 | `rejects missing, malformed, null, credentialed, and path-bearing Origin headers` | Reject untrusted Origin forms. | Each rejected with expected error. | Missing Origin, invalid URL, `null`, credentials, path, and `ftp:` all threw matching errors; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/api-security.ts` |
| SEC-09 | `rejects cross-origin, cross-scheme, cross-site, and missing/invalid Host requests` | Enforce CSRF boundary beyond host string equality. | Cross-origin/scheme/site and bad/missing Host rejected. | All threw matching errors; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/api-security.ts` |
| SEC-10 | `blocks loopback, private, link-local, multicast, CGNAT, and documentation literals by default` | Default-deny dangerous IPv4/IPv6 ranges and mapped addresses. | Every listed literal throws. | All 19 listed hosts threw; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/host-policy.ts` |
| SEC-11 | `always blocks metadata endpoints even when explicitly allowlisted` | Metadata endpoints cannot be approved away. | Allowed-list entries still throw metadata error. | All threw `/metadata/i`; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/host-policy.ts` |
| SEC-12 | `allows private/loopback hosts only when explicitly allowlisted and public IPs in non-production` | Permit local dev/test only by explicit allowlist. | Public IP allowed; loopback/private denied until allowlisted; unlisted private still denied. | Matched all expectations; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/host-policy.ts` |
| SEC-13 | `requires ALLOWED_DB_HOSTS in production for public hosts` | Enforce production host allowlist. | Public host fails without env, passes with `ALLOWED_DB_HOSTS`. | Matched; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/host-policy.ts` |
| SEC-14 | `resolves DNS, rejects mixed public/private answers, and returns a pinned validated address` | Prevent DNS rebinding and mixed-answer bypasses. | Resolves once, pins public IP; mixed/private, metadata, and loopback DNS answers rejected. | Returned pinned `93.184.216.34` (family 4); lookup called once; mixed, metadata, and `::1` answers threw; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/host-policy.ts` |
| SEC-15 | `pins a validated address for an allowlisted localhost name` | Bound dual-stack localhost resolution to one approved address. | Both validated; IPv4 pinned, both addresses returned. | Pinned `127.0.0.1`, two addresses validated; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/host-policy.ts` |
| SEC-16 | `fails closed for unsupported multi-instance deployment topology` | Reject unsupported scaling topology. | Default passes; `multi-instance` throws. | Default accepted; `multi-instance` threw `/single application instance/i`; test passed. | PASS | `tests/database-ide.test.ts`, `lib/database/deployment.ts` |

### Real-DB integration security tests — `tests/integration/db-integration.test.ts`

| ID | Test | Purpose | Expected | Actual | Status | Source |
| --- | --- | --- | --- | --- | --- | --- |
| SEC-17 | `blocks Session B from accessing Session A connections and transactions` | Verify server-side ownership enforcement. | `getConnectionConfig` for Session B throws; cross-session transaction code fails. | Connection lookup threw `Unauthorized`; cross-session `commitManagedTransaction` rejected `Unauthorized`; rollback for owner succeeded. | PASS | `tests/integration/db-integration.test.ts`, `lib/database/connection-manager.ts`, `lib/database/execution-manager.ts` |
| SEC-18 | `blocks SSRF cloud metadata endpoints and sanitizes error credentials` | Verify metadata blocking and secret redaction against real fixture credentials. | Metadata hosts throw; sanitized error omits password. | `169.254.169.254` and `metadata.google.internal` threw; cleaned message did not contain `dg_test_password`. | PASS | `tests/integration/db-integration.test.ts`, `lib/database/host-policy.ts`, `lib/database/api-security.ts` |

### HTTP E2E security tests — `tests/e2e/database-api.spec.ts`

| ID | Test | Purpose | Expected | Actual | Status | Source |
| --- | --- | --- | --- | --- | --- | --- |
| SEC-19 | `rejects missing Origin and cross-origin mutations` | Verify CSRF at real HTTP route boundary. | Missing `Origin` → 400 `Missing Origin`; cross-origin → 400 `Cross-origin`. | Both returned HTTP 400 with matching errors. | PASS | `tests/e2e/database-api.spec.ts`, `app/api/db/connections/route.ts`, `lib/database/api-security.ts` |
| SEC-20 | `blocks cross-session access to connections, queries, cancels, transactions and grid edits` | Verify ownership across all stateful routes. | Session B requests using Session A ids return 403/deny. | Foreign grid-edit, query, discover, transaction/cancel etc. rejected with 403/`Unauthorized`; owner flows succeeded. | PASS | `tests/e2e/database-api.spec.ts`, `app/api/db/**/route.ts` |
| SEC-21 | PostgreSQL/MySQL/MariaDB: `rejects no-PK updates/deletes, invalid columns, and conflicting PKs` | Prevent unsafe/invalid grid mutations before SQL execution. | Insert into no-PK table succeeds; update/delete on no-PK rejected; invalid columns/conflicting PK rejected without partial writes. | All three engines returned 400 with explicit PK/invalid-column/conflict errors; no-PK insert succeeded; no partial mutation observed. | PASS | `tests/e2e/database-api.spec.ts`, `app/api/db/grid-edit/route.ts` |
| SEC-22 | PostgreSQL/MySQL/MariaDB: `detects stale/concurrent modification and rolls back batches` | Prevent silent lost updates and partial stale batches. | Stale update returns 409; mixed valid+stale batch rolls back entirely. | All engines returned 409 for stale update and rolled back batch with no partial write. | PASS | `tests/e2e/database-api.spec.ts`, `app/api/db/grid-edit/route.ts` |
| SEC-23 | `E2E-UI-08` session-isolation portion | Verify different browser session cannot use another session's connection id. | Other context sees empty state; foreign API query returns 403 `Unauthorized`. | Other context showed `No database connections`; foreign query returned 403/`Unauthorized`. | PASS | `tests/e2e/database-workflows.spec.ts`, `lib/database/api-security.ts` |

### Additional grid-edit security/integrity tests (full details in integration and E2E reports)

| ID | Test | Expected / Actual | Status | Source |
| --- | --- | --- | --- | --- |
| SEC-24 | Composite-PK CRUD + value coercion (PG/MySQL/MariaDB, `E2E-API-01..03`) | Insert/update/delete/select with composite PK, NULL/JSON/date/timestamp/decimal/binary values all succeeded with expected affected rows. | PASS | `tests/e2e/database-api.spec.ts`, `app/api/db/grid-edit/route.ts` |
| SEC-25 | PG/MySQL/MariaDB timeout/cancel/transaction hardening (`P9-TX-*`, `P9-MY-*`, `P9-MA-*`) | Pooled session timeout/schema restored; cancellation ownership and failures truthful; aborted commit rejected; connection loss cleanup; fake 10-minute rollback verified. | PASS | `tests/integration/database-hardening.test.ts`, `lib/database/execution-manager.ts` |

## Security Test Execution Evidence

| Command | Observed result |
| --- | --- |
| `bun run typecheck` | PASS |
| `bun run lint` | PASS (0 errors; 1 pre-existing React Compiler warning in `components/connections/connection-dialog.tsx`) |
| `bun run test` | PASS — 3 files, 44 tests (19 unit/security + 10 DB integration + 15 Phase 9 hardening) |
| `bunx playwright test` | PASS — 20 tests (1 legacy + 11 HTTP API + 8 UI) |
| `bun run build` | PASS |

## Remaining Risks and Limitations

- **No user authentication/authorization:** `datagrip_session` is an anonymous session identifier, not login auth. In production (`NODE_ENV === "production"`), `ALLOW_ANY_DB_HOST=true` is blocked without authentication and `ALLOWED_DB_HOSTS` is required so the deployment cannot act as an unauthenticated arbitrary database proxy. Do not expose to untrusted networks without an auth layer, TLS termination, and rate limiting.
- **Host policy scope:** DNS validation uses the Node OS resolver (`dns.lookup`). A compromised resolver/OS routing or app-level egress bypass is outside this control; no network firewall or port allowlist exists (validated hosts can still be contacted on any port 0–65535). `ALLOW_ANY_DB_HOST=true` does not bypass `ALLOWED_DB_HOSTS` for unauthenticated production requests and never unblocks private/loopback/link-local/metadata ranges.
- **Single-instance only:** connection/query/transaction state is process-local; `DATAGRIP_DEPLOYMENT_MODE` rejects multi-instance modes. Do not horizontally scale.
- **Persistent browser state:** `stores/connection-store.ts` strips `password` and redacts embedded passwords in `connectionUrl` (including `?password=` query parameters) in both `partialize` and v2 state migration (`datagrip-connections`). Other persisted fields are host/port/database/username/name/SSL mode.
- **Secret/error surface:** `sanitizeDbError` redacts URL credentials and `password=` parameters, but other driver error text can reveal schema/object names or server details. Review before exposing errors to untrusted users.
- **Test coverage gap:** `parseJsonWithLimit` exact 2 MB boundary, malformed JSON, and oversized `Content-Length` behavior are implemented but not directly asserted by a dedicated test; HTTP E2E covers valid JSON and CSRF paths. Add focused unit tests when touching this helper.
- **Sensitive operations:** destructive SQL actions still rely on existing confirmations and user intent; the grid API does not enforce confirmation (client UI does). API clients with a valid session can issue DDL/DML by design.
