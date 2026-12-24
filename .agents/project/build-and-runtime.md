# Build and Runtime

## Scripts (`package.json`)

| Script | Command | Notes |
| --- | --- | --- |
| `dev` | `next dev` | Next.js 16 dev server |
| `build` | `next build` | Production build |
| `start` | `next start` | Serves built app (default port 3000; Playwright passes `-- -p 3000`) |
| `lint` | `eslint` | Flat config `eslint.config.mjs` |
| `format` | `prettier --write "**/*.{ts,tsx}"` | Uses `.prettierrc` and tailwind plugin |
| `typecheck` | `tsc --noEmit` | Strict TypeScript |
| `test` | `vitest run` | Includes unit + integration; excludes `tests/e2e/**` |
| `test:e2e` | `playwright test` | See [`testing-strategy.md`](./testing-strategy.md) |
| `test:e2e:headed` | `playwright test --headed` | |
| `test:e2e:ui` | `playwright test --ui` | |
| `test:e2e:report` | `playwright show-report` | |

No `packageManager` field is declared. A `bun.lock` exists in the repo, and the environment used Bun at `/home/farhan/.bun/bin/bun` (version observed during setup), while `npm`/Node and `pnpm` were also available. `playwright.config.ts` hardcodes `/home/farhan/.bun/bin/bun`; that is machine-specific. Do not add or claim nonexistent scripts; if adding one, update `package.json` and docs together.

## Environment Variables

Only these process env vars are read by app code (verified in `lib/database/api-security.ts`, `host-policy.ts`, `deployment.ts`):

| Variable | Effect |
| --- | --- |
| `ALLOWED_DB_HOSTS` | Comma-separated hostnames/IPs explicitly permitted. Required to permit loopback/private/link-local etc. (including `localhost`/`127.0.0.1`) and, in production, required for public hosts unless `ALLOW_ANY_DB_HOST=true`. Cloud metadata endpoints remain blocked even if listed. |
| `ALLOW_ANY_DB_HOST` | When exactly `"true"`, skips the production allowlist requirement for hostnames; does not bypass blocked private/loopback/link-local/metadata IP rules. |
| `NODE_ENV` | `"production"` activates the production host allowlist and sets session cookie `secure`. Next.js sets this during build/start. |
| `DATAGRIP_DEPLOYMENT_MODE` | Optional. Defaults to `"single"`; `"single"`/`"single-instance"` accepted, any other value fails closed with HTTP 503 at the API boundary. |

`PG*`/`MYSQL*` env vars are not used by app connection code; connections come from the UI dialog. Test credentials are hardcoded in `tests/integration/db-integration.test.ts` and `docker-compose.test.yml` (local fixtures only). Do not introduce new env vars in docs as if they exist; check source.

## Next.js Conventions (Version 16)

- The repository uses Next.js `16.5.1` App Router. Root `AGENTS.md` warns the APIs differ from older training data; before writing Next.js-specific code, read the relevant guide under `node_modules/next/dist/docs/`.
- `next.config.ts` is `const nextConfig: NextConfig = {}` — no custom webpack/turbopack config, redirects, or experimental flags. Next-specific issues should be solved using documented v16 patterns, not `module.exports` legacy forms.
- Route handlers are at `app/api/db/**/route.ts`, export `POST`/`DELETE` async functions, use `Request`/`NextResponse`, `cookies()` from `next/headers` (async in this version — `await cookies()` is used), and `NextResponse.json`. They assume Node runtime (need `pg`/`mysql2` and Node crypto/globalThis); do not add `export const runtime = "edge"`.
- `app/layout.tsx` uses `next/font/google` variables and wraps providers. `suppressHydrationWarning` is on `<html>` due to theme class changes.
- Client components declare `"use client"` at top. `@monaco-editor/react` must remain dynamically imported with `ssr: false` to avoid SSR failures.
- Root `AGENTS.md` contains auto-generated nextjs-agent-rules/upgrade blocks written by `next dev`; do not remove them.

## Tailwind and shadcn

- Tailwind v4 via `@tailwindcss/postcss`; no `tailwind.config.*`. Tokens in `app/globals.css` via `@import "tailwindcss"`, `@import "tw-animate-css"`, shadcn CSS, `@theme inline`.
- `components.json`: style `base-mira`, rsc true, tsx true, tailwind css `app/globals.css`, baseColor `zinc`, cssVariables true, iconLibrary `tabler`, aliases `@/components`, `@/lib/utils`, `@/components/ui`.
- `lib/utils.ts` re-exports `cn` from the `cn` package (not clsx/tailwind-merge directly).
- `components/ui/*` are Base UI/shadcn wrappers; app code imports `lucide-react` icons, while some UI primitives use `@tabler/icons-react`.

## Runtime Constraints and Operational Notes

- Server DB state (`globalThis.__datagripDbStore`, `globalThis.__datagripExecStore`) is in-process memory. A server restart drops all live connections, active queries, and transactions; multiple server workers/instances do not share connections. Next dev hot reload relies on `globalThis` to retain maps. **Deployment topology is single-instance only**; `assertSupportedDeploymentTopology()` fails closed for multi-instance modes. Horizontal scaling would require shared session/config/query/transaction state and cross-instance cancel/transaction routing.
- Pools are bounded (6 connections each for `pg` and `mysql2`) with 8s connect timeout and 60s pg idle timeout. PostgreSQL pools also set 30s default `statement_timeout` and `timezone=UTC`; MySQL/MariaDB pools use UTC timezone and string date/big-number/JSON handling. Connection hosts are DNS-resolved/validated and pinned to an approved IP; private/loopback hosts require `ALLOWED_DB_HOSTS`.
- Live connection configs persist only while the Node process lives and only for the session cookie that registered them. Client localStorage persists safe connection metadata and requires password re-entry after reload.
- Grid edits are atomic batches with PK validation; invalid columns/PK issues are rejected before any SQL runs; stale updates return 409 and roll back. See [`api-contracts.md`](./api-contracts.md).
- Server secrets are not persisted; do not add disk storage without an explicit security design.
- Query requests can be up to 500,000 SQL characters; request bodies are capped at 2 MB JSON by `parseJsonWithLimit`.
- `Bun`-installed `node_modules` may be used with `npm` scripts in this environment; the observed toolchecks were run with `npm run ...`/`npx vitest ...`.
- Playwright E2E server requires a prior build (`bun run start` serves production build). Port 3000 must be free; `playwright.config.ts` uses `reuseExistingServer: false` and injects `ALLOWED_DB_HOSTS=127.0.0.1,localhost` and `DATAGRIP_DEPLOYMENT_MODE=single-instance`. Do not run lint concurrently with Playwright because Playwright clears `test-results/`.
- Performance benchmark script `scripts/phase9-benchmark.ts` (not an npm script) starts its own production server on port 3100, seeds PG fixture, and writes root `PHASE_9_PERFORMANCE_RESULTS.json`. Run `bun run build` first.
- The repo tracks an old `test-results/.../trace.zip` from the initial commit; Playwright clears `test-results/` when run, so expect a deletion in `git status` until restored. Avoid committing new Playwright artifacts.

## Build Verification Checklist

- [ ] `npm run typecheck` ran.
- [ ] `npm run lint` ran and warnings triaged (known warning: React Compiler incompatible-library `form.watch` in `components/connections/connection-dialog.tsx`).
- [ ] Unit tests ran (`npx vitest run tests/database-ide.test.ts`).
- [ ] If DB layer touched: Docker fixtures started; integration tests ran.
- [ ] If UI/flow touched: `npm run build`; E2E prerequisites satisfied or status recorded as `NOT RUN`/`BLOCKED`.
- [ ] No changes to `package.json`/lockfile unless dependencies deliberately changed.
