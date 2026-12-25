# `@datagrip/api`

Backend API service for DataGrip (Bun + Hono + TypeScript + PostgreSQL + MySQL/MariaDB).

## Architecture

```text
apps/api/
├── src/
│   ├── index.ts                 # Bun.serve entrypoint + graceful shutdown
│   ├── app.ts                   # Hono app factory + middleware + route wiring
│   ├── types.ts                 # Hono AppEnv & context variable types
│   ├── config/
│   │   ├── env.ts               # Zod-validated environment configuration
│   │   └── deployment.ts        # Single-instance topology enforcement
│   ├── routes/
│   │   └── health.routes.ts     # /health and /health/ready route definitions
│   ├── controllers/
│   │   └── health.controller.ts # HTTP handlers for health endpoints
│   ├── services/
│   │   └── health.service.ts    # Liveness & readiness validation logic
│   ├── repositories/
│   │   └── health.repository.ts # Non-sensitive runtime memory store metrics
│   ├── middleware/
│   │   ├── cors.middleware.ts
│   │   ├── error.middleware.ts
│   │   ├── logger.middleware.ts
│   │   └── request-id.middleware.ts
│   ├── database/
│   │   ├── connection-manager.ts
│   │   ├── execution-manager.ts
│   │   ├── host-policy.ts
│   │   ├── query-pagination.ts
│   │   ├── adapters/
│   │   │   ├── database-adapter.ts
│   │   │   ├── row-mapping.ts
│   │   │   ├── postgres/postgres-adapter.ts
│   │   │   └── mysql/mysql-adapter.ts
│   │   └── index.ts
│   └── utils/
│       ├── error-sanitizer.ts
│       └── logger.ts
├── tests/
├── Dockerfile
├── package.json
└── tsconfig.json
```

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `HOST` / `API_HOST` | `127.0.0.1` | Bind address |
| `PORT` / `API_PORT` | `4000` | Listen port (`1-65535`) |
| `DATAGRIP_DEPLOYMENT_MODE` | `single-instance` | Must be `single` or `single-instance` |
| `DATAGRIP_CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated allowed CORS origins |
| `DATAGRIP_POOL_MAX` | `5` (`2` serverless) | Max pool size per DB (`1-10`) |
| `DATAGRIP_QUERY_RESULT_LIMIT` | `500` | Default query page size |
| `DATAGRIP_QUERY_RESULT_LIMIT_MAX` | `5000` | Max query page size |
| `DATAGRIP_BLOCK_PRIVATE_NETWORKS` | `false` | Set `true` to block private/loopback ranges |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, or `error` |

## Endpoints

- `GET /health` — Liveness probe (`200 OK`)
- `GET /health/ready` — Readiness probe validating env, topology, drivers, and `@datagrip/contracts` (`200 OK` or `503 Service Unavailable`)

## Scripts

- `bun run dev` — Start development watcher
- `bun run start` — Start API server
- `bun run build` — Bundle API for Bun runtime (`dist/index.js`)
- `bun run typecheck` — Run TypeScript typechecking
- `bun run test` — Run API test suite (`bun test`)
