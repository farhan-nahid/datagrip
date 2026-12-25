# DataGrip — Web Database IDE

A professional, desktop-oriented database management IDE inspired by JetBrains DataGrip, built with **Next.js 16 (App Router)**, **TypeScript (strict mode)**, **Tailwind CSS v4**, **shadcn/ui**, **Monaco Editor**, **Zustand**, **TanStack Query**, **TanStack Table**, **PostgreSQL (`pg`)**, and **MySQL/MariaDB (`mysql2`)**.

---

## Key Features

- **Database Explorer & Lazy Introspection**
  - Connects initially to the configured maintenance/initial database (`postgres`, `mysql`, etc.) without cluttering the tree.
  - On-demand **Manage Databases** dialog and clickable `X of Y` DataGrip-style database selector popover (`All databases`, wildcard pattern filtering, template database toggle, schema preview).
  - Lazy loading for schemas, tables, views, functions, procedures, sequences, types, columns, indexes, and constraints.
  - Dynamic, node-aware nested context menus (`Properties`, `New`, `Copy/Paste`, `Refresh`, `Rename`, `Set Color`, `SQL Scripts`, `Object Actions`, `Table Designer`, `Import/Export`, `ER Diagram`, `Schema Compare`, `Drop Database...`, `Remove Data Source`).
- **Monaco SQL Editor & Execution**
  - Multi-tab SQL consoles with schema-aware autocomplete, `sql-formatter` (`Ctrl+Alt+L`), 10 synchronized IDE + Monaco themes, font-size controls (`10px`–`24px`), and `Ctrl + Mouse Wheel` zoom.
  - Real query cancellation (`AbortController` + `POST /api/db/query/cancel` issuing `pg_cancel_backend` / MySQL `KILL QUERY`).
  - Dedicated pinned-client transaction manager (`Auto` / `Manual` commit modes, `BEGIN`, `COMMIT`, `ROLLBACK`, 10-minute idle cleanup).
- **Server-Side Paginated Data Grid & Editing**
  - Server-side paginated SQL execution (`lib/database/query-pagination.ts`) with configurable result limits (`50`, `100`, `250`, `500`, `1000` rows per page) so large tables never flood browser memory.
  - Staged inline cell editing, row insertion, row deletion, **Review SQL**, **Revert**, and transactional **Apply** (`POST /api/db/grid-edit`) using server-verified primary keys and optimistic concurrency checks.
  - Export to CSV, JSON, and Excel-compatible `.xls`, plus CSV/JSON import.
- **Query Execution Plan**
  - Real `EXPLAIN (FORMAT JSON)` / `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` (with explicit side-effect confirmation dialog) and MySQL `EXPLAIN FORMAT=JSON` tree + node properties inspector.
- **Persistence & Preferences**
  - Versioned `localStorage` persistence via Zustand (`datagrip-connections`, `datagrip-explorer`, `datagrip-editor`, `datagrip-workspace`, `datagrip-preferences`) using an SSR-safe storage wrapper (`lib/safe-storage.ts`).
  - Passwords are never persisted in `localStorage`; reloaded connections prompt via `ReconnectPasswordDialog`.

---

## Supported Databases

| Engine | Status | Driver / Adapter |
|---|---|---|
| **PostgreSQL** (tested on 18) | Implemented | `pg` (`lib/database/adapters/postgres-adapter.ts`) |
| **MySQL** (tested on 8.4) | Implemented | `mysql2` (`lib/database/adapters/mysql-adapter.ts`) |
| **MariaDB** (tested on 11) | Implemented | `mysql2` (`lib/database/adapters/mysql-adapter.ts`) |
| SQLite / SQL Server / MongoDB | UI config only | Throws `"Backend adapter ... is not configured yet"` |

---

## Architecture

```text
app/
├── api/db/
│   ├── connections/route.ts   # Connect, test, disconnect, session cookie, host policy
│   ├── discover/route.ts      # Lazy discovery (databases, schemas, objects, columns, properties, DDL)
│   ├── query/route.ts         # Paginated & managed SQL execution
│   ├── query/cancel/route.ts  # Active query cancellation (pg_cancel_backend / KILL QUERY)
│   ├── transaction/route.ts   # Pinned-client BEGIN / COMMIT / ROLLBACK
│   ├── grid-edit/route.ts     # Transactional, PK-verified INSERT / UPDATE / DELETE
│   └── objects/route.ts       # CREATE / RENAME / DROP / TRUNCATE
├── globals.css
├── layout.tsx
└── page.tsx
components/                    # Modular IDE UI (explorer, sql-editor, results, settings, dialogs)
lib/database/
├── adapters/                  # DatabaseAdapter interface, PostgresAdapter, MysqlAdapter, row-mapping
├── api-security.ts            # Zod schemas, CSRF origin checks, 2 MB limit, error sanitization
├── host-policy.ts             # SSRF metadata block & DNS resolution pinning
├── deployment.ts              # Deployment topology validation
├── connection-manager.ts      # Session-scoped connection configs & pools
├── execution-manager.ts       # Query tracking, cancellation, timeout restoration, transactions
├── explain-parser.ts          # PostgreSQL & MySQL JSON EXPLAIN parser
└── query-pagination.ts        # Server-side pagination wrapper & row limits
stores/                        # 5 persisted Zustand stores
```

---

## Local Setup & Configuration

### Prerequisites
- [Bun](https://bun.sh/) (or Node.js 20+)
- Docker & Docker Compose (optional, for isolated test databases)

### Install & Run

```bash
bun install
bun run dev
```

Open `http://127.0.0.1:3000`.

### Environment Variables

For local development connecting to `localhost` / `127.0.0.1`, create `.env.development.local`:

| Variable | Description |
|---|---|
| `DATAGRIP_DEPLOYMENT_MODE` | Deployment topology mode (`single-instance` for local/single-instance; see `lib/database/deployment.ts`). |

---

## Testing & Verification

### Start Isolated Test Databases
```bash
docker compose -f docker-compose.test.yml up -d --wait
```
Exposes `127.0.0.1:54329` (PostgreSQL 18), `127.0.0.1:33069` (MySQL 8.4), and `127.0.0.1:33079` (MariaDB 11).

### Commands
- `bun run lint` — Biome lint & format check (`biome check .`)
- `bun run typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `bun run check` — Runs `lint` + `typecheck`
- `bun run format` — Formats codebase with Biome
- `bun run test` — Runs Vitest unit & real-DB integration suites (`tests/database-ide.test.ts`, `tests/integration/db-integration.test.ts`, `tests/integration/database-hardening.test.ts`)
- `bun run build` — Production Next.js build
- `bun run test:e2e` — Playwright E2E suite (Chromium, Firefox, WebKit, accessibility, responsive)

### Detailed Reports
- [Integration Testing](docs/testing/integration-testing.md)
- [End-to-End Testing](docs/testing/end-to-end-testing.md)
- [Security Assessment](docs/security/security-assessment.md)
- [Performance Benchmarks](docs/performance/benchmark-results.md)

---

## Security Model

- **No Plaintext Password Storage:** `connection-store` strips passwords in `partialize`; `sanitizeDbError` redacts embedded URL credentials and `password=` fragments from API errors.
- **Session Ownership:** `datagrip_session` (`HttpOnly; SameSite=Strict`) binds every registered `connectionId`, active query, and transaction to its creating session.
- **CSRF & Body Limits:** `verifyCsrfOrigin` enforces same-origin `Origin` checks; `parseJsonWithLimit` caps payloads at 2 MB; all routes validate inputs with Zod.
- **SSRF Protection:** `host-policy.ts` blocks cloud metadata endpoints (`169.254.169.254`, `fd00:ec2::254`, `metadata.google.internal`) with DNS resolution pinning.
- **SQL Safety:** Parameterized queries for values and `quotePgIdent` / `quoteMysqlIdent` for identifiers; `DropDatabaseDialog` requires typing the exact database name.

## Standalone API & Docker Deployment

The IDE runs as a decoupled Next.js 16 frontend (`apps/web`) and standalone Bun + Hono API (`apps/api`) backed by Redis for distributed session and rate-limit state:

1. Copy `.env.example` to `.env` and configure `NEXT_PUBLIC_API_URL`, `DATAGRIP_CORS_ORIGINS`, and `REDIS_URL`.
2. Start the full stack (Redis + API + Web):
   ```bash
   docker compose up -d --build
   ```
3. Optional same-origin reverse proxy (Nginx on port `8080`):
   ```bash
   docker compose --profile proxy up -d --build
   ```
4. Verify API liveness and readiness:
   - `GET /health` → `200 OK`
   - `GET /health/ready` → `200 OK` (validates environment, topology, database drivers, contracts, and Redis connectivity)
