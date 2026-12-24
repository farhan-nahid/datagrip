# Phase 9 Performance Report

**Date:** 2026-12-24
**Harness:** `scripts/phase9-benchmark.ts`
**Raw evidence:** `PHASE_9_PERFORMANCE_RESULTS.json` (generated `2026-12-24T09:11:47.879Z`)
**Database fixture:** PostgreSQL 18.7 in `datagrip_test_postgres` (Docker, `127.0.0.1:54329`, DB `dg_main`, table `p9_bench_rows`)
**App server:** production build (`bun run build`) served by `bun run start -- -p 3100`; env `ALLOWED_DB_HOSTS=127.0.0.1,localhost`, `DATAGRIP_DEPLOYMENT_MODE=single-instance`
**Browser:** headless Chromium via Playwright, viewport 1440×900, fresh browser context per row count

## Verdict

**PASS — benchmark completed for all four required sizes: 2,000 / 50,000 / 100,000 / 500,000 rows.** All values below are real measurements recorded in `PHASE_9_PERFORMANCE_RESULTS.json`; no browser memory or rendering values are estimated or inferred.

Seeding 500,000 rows into `p9_bench_rows` completed in **3,434 ms** in the final harness run (console output). Each query selected `id, label, amount, active, created_at` with `WHERE id <= N ORDER BY id` and returned exactly `N` rows.

## Results

### Query, payload, and browser rendering

| Rows | Rows returned | Backend `executionTimeMs` | Payload decoded (MiB / bytes) | Payload encoded (MiB / bytes) | Browser API total (ms) | Headers (ms) | JSON parse (ms) | Render first page (ms) | Total response→first page rendered (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2,000 | 2,000 | 11 | 0.19 / 198,060 | 0.02 / 20,971 | 30.8 | 27.6 | 3.2 | 32.7 | 63.5 |
| 50,000 | 50,000 | 76 | 4.86 / 5,098,063 | 0.50 / 522,963 | 206.4 | 138.1 | 68.3 | 45.7 | 252.1 |
| 100,000 | 100,000 | 135 | 9.74 / 10,218,068 | 1.00 / 1,048,170 | 370.9 | 233.7 | 137.2 | 71.4 | 442.3 |
| 500,000 | 500,000 | 635 | 49.57 / 51,978,068 | 5.15 / 5,404,500 | 1,634.3 | 1,120.4 | 513.9 | 167.5 | 1,801.8 |

Measurement sources/definitions:

- **Backend query time:** `result.executionTimeMs` returned by `POST /api/db/query`.
- **API total / headers / parse:** in-page `performance.now()` instrumentation around `fetch` start, response headers received, and `Response.prototype.json` completion.
- **Render first page:** from JSON parse completion to MutationObserver seeing the first page's 50th row (`tr[data-row-index="49"] td[data-column="id"]` text `50`) in the real UI.
- **Total response→rendered:** fetch start to first-page render.
- **Payload decoded/encoded:** browser Resource Timing `decodedBodySize` / `encodedBodySize` for the `/api/db/query` resource. The 500,000-row response exceeded Chromium's inspector response-body cache, so size/status were captured in-page via Resource Timing and the instrumented response parser instead of `response.text()`; this is still the real browser network payload. Encoded size depends on Next.js response compression.

### Browser memory (CDP JS heap)

Measured with Chrome DevTools Protocol `Runtime.getHeapUsage` (`usedSize`, bytes) before/after forced `HeapProfiler.collectGarbage`. Delta is relative to the same fresh context's baseline heap after GC.

| Rows | Baseline before GC (bytes) | Baseline after GC (bytes) | After render before GC (bytes) | After render after GC (bytes) | Heap delta after GC (bytes / MiB) | Heap delta before GC (bytes / MiB) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2,000 | 29,319,372 | 22,535,592 | 32,423,224 | 26,422,876 | 3,887,284 / 3.71 | 3,103,852 / 2.96 |
| 50,000 | 27,326,304 | 21,582,000 | 46,458,368 | 37,469,948 | 15,887,948 / 15.15 | 19,132,064 / 18.25 |
| 100,000 | 27,304,492 | 21,583,872 | 50,371,096 | 49,028,168 | 27,444,296 / 26.17 | 23,066,604 / 22.00 |
| 500,000 | 27,576,832 | 21,581,168 | 147,805,224 | 140,949,088 | 119,367,920 / 113.84 | 120,228,392 / 114.66 |

This is Chromium JS heap usage, not process RSS, GPU/native memory, or browser UI process memory. Values are a single fresh-context measurement per row count, not averages across runs. The large 500,000-row result remains materialized in browser memory (~113.84 MiB JS heap delta after forced GC), consistent with full JSON transfer and full-result storage in `editor-store`; only 50 rows are rendered per page.

### Pagination (50 rows/page)

The DataGrid renders 50 DOM rows at a time from the full in-memory result. "Next Page latency" is from clicking the Next Page control to the mutation showing row index 50 with `id=51`.

| Rows | Page size | DOM rows page 1 | DOM rows page 2 | Next Page latency (ms) | First ID page 2 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2,000 | 50 | 50 | 50 | 23.4 | `51` |
| 50,000 | 50 | 50 | 50 | 26.5 | `51` |
| 100,000 | 50 | 50 | 50 | 23.0 | `51` |
| 500,000 | 50 | 50 | 50 | 22.3 | `51` |

Pagination stays roughly constant (~22–27 ms) as row count grows because page slicing is client-side and only 50 rows render; however, full payload transfer, JSON parsing, heap, and server execution still grow with result size.

### Cancellation responsiveness

Two real cancellation paths were measured per row count:

1. **UI Stop:** run `SELECT pg_sleep(0.001), id FROM p9_bench_rows WHERE id <= N;`, click Stop after ~300 ms, measure click until `"Executing query..."` disappears.
2. **Backend cancel API:** start the same query via `POST /api/db/query` with an `executionId`, wait 300 ms from request start, call `POST /api/db/query/cancel`, measure cancel acknowledgement, query settlement, HTTP statuses, and error truthfulness.

| Rows | UI Stop click→idle (ms) | Idle confirmed | Wait before cancel API (ms) | Cancel API ack (ms) | Query settled after cancel request (ms) | Query total (ms) | Cancel HTTP / ok | Query HTTP / error | Cancelled correctly |
| ---: | ---: | --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| 2,000 | 44.5 | true | 300.5 | 5.3 | 6.3 | 306.8 | 200 / true | 400 / `Query cancelled by user.` | true |
| 50,000 | 34.9 | true | 300.5 | 4.8 | 5.6 | 306.1 | 200 / true | 400 / `Query cancelled by user.` | true |
| 100,000 | 34.1 | true | 300.5 | 4.2 | 5.2 | 305.7 | 200 / true | 400 / `Query cancelled by user.` | true |
| 500,000 | 33.7 | true | 300.5 | 5.1 | 5.1 | 305.6 | 200 / true | 400 / `Query cancelled by user.` | true |

Cancel API responses were `{ ok: true, message: "Cancelled PostgreSQL backend PID <pid>" }`. Cancel acknowledgement was ~4–5 ms and query settlement after cancel request was ~5–6 ms; UI Stop returned to idle in ~34–45 ms. No query returned a false success after cancellation.

## Interpretation and Limits

- **Full results are materialized end-to-end.** The benchmark demonstrates correct client pagination to 50 rendered rows, but the API and browser still transfer, parse, and retain every row. 500,000 rows produced a ~49.57 MiB uncompressed JSON payload (~5.15 MiB encoded) and ~113.84 MiB JS heap delta after GC. This is the main scalability risk; add row caps, streaming/cursor pagination, or server-side paging if larger datasets are expected.
- **Single run per size, local fixture.** Results are one run per row count in fresh contexts against local Docker PostgreSQL 18.7, headless Chromium, and a local production server. There are no warmup iterations, confidence intervals, cross-run variance, network latency injection, or concurrent-user load. Do not treat these as production SLA numbers.
- **Backend memory/CPU not measured.** Query time is the backend-reported execution time; server process RSS/CPU/GC and PostgreSQL memory/IO were not measured. Browser memory is only Chromium JS heap via CDP, not total OS/browser memory.
- **PostgreSQL only.** MySQL 8.4 and MariaDB 11 large-result performance was not benchmarked. Their integration tests cover correctness, timeouts, cancellation, and transactions only.
- **Cancellation test shape:** cancellation used a row-limited `pg_sleep(0.001)` SELECT so it stays cancellable while exercising the real query/cancel APIs. It does not benchmark cancellation of every query type (e.g. DDL, writes, COPY, or long transactional locks).
- **Rendering measurement scope:** "render" measures first-page row appearance in the DOM via MutationObserver, not paint timing, frame drops, layout cost, or full browser frame budget. Pagination latency similarly measures DOM mutation after click.
- **Single-instance only:** the benchmark server runs one app instance; horizontal scaling is unsupported and not tested.

## Reproduce

Prerequisites: Docker fixtures healthy (`docker compose -f docker-compose.test.yml up -d`), dependencies installed, port 3100 free.

```bash
bun run build
bun scripts/phase9-benchmark.ts
```

The script seeds `p9_bench_rows` (up to 500,000 rows), starts a production server on port 3100, runs the four row counts in fresh Chromium contexts, shuts the server down, and writes `PHASE_9_PERFORMANCE_RESULTS.json`.
