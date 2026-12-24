import { spawn, spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";

/**
 * Database performance benchmark harness.
 *
 * Uses a production build (`bun run build` first) served on port 3100, seeds
 * 500,000 rows in the PostgreSQL 18 Docker fixture, then drives the real UI in
 * Chromium for 2k / 50k / 100k / 500k row queries. Measures:
 * - server-reported query time
 * - browser HTTP/fetch/JSON/React render timings (instrumented in-page)
 * - API payload bytes
 * - browser JS heap usage via Chrome DevTools Protocol (before/after GC)
 * - server-side pagination latency (50 rows/page, including the page-2 API round trip)
 * - UI stop + backend cancellation responsiveness
 */

const PORT = 3100;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const ROW_COUNTS = [2_000, 50_000, 100_000, 500_000];
const MAX_ROWS = 500_000;
const OUTPUT_FILE =
  process.env.BENCHMARK_OUTPUT_FILE ?? "docs/performance/benchmark-results.json";
const PG_CONTAINER = process.env.BENCHMARK_PG_CONTAINER ?? "datagrip_test_postgres";

const PG = {
  host: "127.0.0.1",
  port: 54329,
  database: "dg_main",
  username: "dg_test",
  password: "dg_test_password",
};

interface HeapSnapshot {
  baselineBeforeGcBytes: number;
  baselineAfterGcBytes: number;
  afterRenderBeforeGcBytes: number;
  afterRenderAfterGcBytes: number;
}

interface RowCountResult {
  rows: number;
  requestedRows: number;
  queryRowsReturned: number;
  hasMoreOnFirstPage: boolean;
  serverQueryMs: number;
  payloadBytes: number;
  payloadMiB: number;
  payloadEncodedBytes: number;
  payloadEncodedMiB: number;
  browserApiMs: number;
  browserHeadersMs: number;
  browserBodyParseMs: number;
  browserRenderMs: number;
  browserTotalToRenderedMs: number;
  pagination: {
    pageSize: number;
    domRowsPage1: number;
    domRowsPage2: number;
    nextPageLatencyMs: number;
    firstIdOnPage2: string | null;
  };
  browserMemory: HeapSnapshot;
  uiStopCancellation: {
    clickToIdleMs: number;
    idleConfirmed: boolean;
  };
  backendCancellation: {
    waitBeforeCancelMs: number;
    cancelAckMs: number;
    querySettledAfterCancelMs: number;
    queryTotalMs: number;
    cancelHttpStatus: number;
    cancelOk: boolean;
    cancelMessage: string | null;
    queryHttpStatus: number;
    queryError: string | null;
    cancelledCorrectly: boolean;
  };
}

function log(message: string): void {
  process.stdout.write(`[benchmark] ${message}\n`);
}

async function waitForServer(timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE_URL, { redirect: "manual" });
      if (res.status < 500) return;
    } catch {
      // server not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Server at ${BASE_URL} did not become ready within ${timeoutMs}ms`);
}

function seedBenchmarkTable(): void {
  const sql = `
    DROP TABLE IF EXISTS p9_bench_rows;
    CREATE TABLE p9_bench_rows (
      id integer PRIMARY KEY,
      label text NOT NULL,
      amount numeric(12,2) NOT NULL,
      active boolean NOT NULL,
      created_at timestamptz NOT NULL
    );
    INSERT INTO p9_bench_rows (id, label, amount, active, created_at)
    SELECT
      g,
      'row_' || g,
      round((g % 10000)::numeric / 100, 2),
      (g % 2 = 0),
      timestamptz '2026-01-01 00:00:00+00' + (g || ' seconds')::interval
    FROM generate_series(1, ${MAX_ROWS}) AS g;
    ANALYZE p9_bench_rows;
  `;
  const started = performance.now();
  const result = spawnSync(
    "docker",
    [
      "exec",
      "-i",
      PG_CONTAINER,
      "psql",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "dg_test",
      "-d",
      "dg_main",
    ],
    { input: sql, encoding: "utf8" },
  );
  if (result.status !== 0) {
    throw new Error(`Failed to seed benchmark table: ${result.stderr || result.stdout}`);
  }
  log(
    `Seeded ${MAX_ROWS.toLocaleString()} rows in ${Math.round(performance.now() - started)} ms`,
  );
}

async function connectViaUi(page: Page, name: string): Promise<void> {
  await page.goto(BASE_URL);
  await page.getByRole("button", { name: "Add Data Source" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("New Data Source Connection").waitFor();
  await page.locator("#conn-name").fill(name);
  await page.locator("#conn-host").fill(PG.host);
  await page.locator("#conn-port").fill(String(PG.port));
  await page.locator("#conn-db").fill(PG.database);
  await page.locator("#conn-user").fill(PG.username);
  await page.locator("#conn-pass").fill(PG.password);
  await dialog.getByRole("button", { name: "Connect & Discover" }).click();
  const row = page.getByRole("treeitem").filter({ hasText: name }).first();
  await row.waitFor({ state: "visible", timeout: 30_000 });
}

async function setEditorSql(page: Page, sql: string): Promise<void> {
  const view = page.locator(".monaco-editor .view-lines").first();
  await view.waitFor({ state: "visible", timeout: 30_000 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((text) => navigator.clipboard.writeText(text), sql);
  await view.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Control+V");
  await page.waitForTimeout(100);
}

async function instrumentPage(page: Page): Promise<void> {
  await page.evaluate(() => {
    interface BenchmarkState {
      fetchStart?: number;
      fetchHeaders?: number;
      jsonParsed?: number;
      renderedAt?: number;
      responseSummary?: {
        ok?: boolean;
        error?: string;
        result?: {
          rowCount?: number;
          executionTimeMs?: number;
          hasMore?: boolean;
        };
      };
      payloadDecodedBytes?: number;
      payloadEncodedBytes?: number;
      payloadTransferBytes?: number;
    }
    const w = window as unknown as { __datagripBench?: BenchmarkState };
    w.__datagripBench = {};

    const originalFetch = window.fetch.bind(window);
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const input = args[0];
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const isQuery = url.includes("/api/db/query") && !url.includes("/cancel");
      if (isQuery) {
        const state = w.__datagripBench!;
        state.fetchStart = performance.now();
        state.fetchHeaders = undefined;
        state.jsonParsed = undefined;
        state.renderedAt = undefined;
        state.responseSummary = undefined;
        state.payloadDecodedBytes = undefined;
        state.payloadEncodedBytes = undefined;
        state.payloadTransferBytes = undefined;
        const response = await originalFetch(...args);
        state.fetchHeaders = performance.now();
        return response;
      }
      return originalFetch(...args);
    };

    const originalJson = Response.prototype.json;
    Response.prototype.json = async function patchedJson(
      this: Response,
      ...args: unknown[]
    ) {
      const result = await (originalJson as (...a: unknown[]) => Promise<unknown>).apply(
        this,
        args,
      );
      const url = this.url;
      if (url.includes("/api/db/query") && !url.includes("/cancel")) {
        const state = w.__datagripBench!;
        if (state.fetchStart !== undefined) {
          state.jsonParsed = performance.now();
          const payload = result as {
            ok?: boolean;
            error?: string;
            result?: {
              rowCount?: number;
              executionTimeMs?: number;
              hasMore?: boolean;
            };
          };
          state.responseSummary = {
            ok: payload?.ok,
            error: payload?.error,
            result: payload?.result
              ? {
                  rowCount: payload.result.rowCount,
                  executionTimeMs: payload.result.executionTimeMs,
                  hasMore: payload.result.hasMore,
                }
              : undefined,
          };
        }
      }
      return result as never;
    } as typeof Response.prototype.json;

    const observer = new MutationObserver(() => {
      const state = w.__datagripBench!;
      if (state.renderedAt !== undefined || state.jsonParsed === undefined) return;
      const cell = document.querySelector('tr[data-row-index="49"] td[data-column="id"]');
      if (cell && cell.textContent?.trim() === "50") {
        state.renderedAt = performance.now();
        observer.disconnect();
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
}

async function readPhaseState(page: Page): Promise<{
  fetchStart: number;
  fetchHeaders: number;
  jsonParsed: number;
  renderedAt: number;
  responseSummary: {
    ok?: boolean;
    error?: string;
    result?: {
      rowCount?: number;
      executionTimeMs?: number;
      hasMore?: boolean;
    };
  };
  payloadDecodedBytes: number;
  payloadEncodedBytes: number;
  payloadTransferBytes: number;
}> {
  return page.evaluate(() => {
    const state = (
      window as unknown as {
        __datagripBench: {
          fetchStart: number;
          fetchHeaders: number;
          jsonParsed: number;
          renderedAt: number;
          responseSummary?: {
            ok?: boolean;
            error?: string;
            result?: {
              rowCount?: number;
              executionTimeMs?: number;
              hasMore?: boolean;
            };
          };
          payloadDecodedBytes?: number;
          payloadEncodedBytes?: number;
          payloadTransferBytes?: number;
        };
      }
    ).__datagripBench;
    const entries = performance.getEntriesByType(
      "resource",
    ) as PerformanceResourceTiming[];
    const queryEntry = entries
      .filter(
        (entry) =>
          entry.name.includes("/api/db/query") && !entry.name.includes("/cancel"),
      )
      .at(-1);
    return {
      fetchStart: state.fetchStart,
      fetchHeaders: state.fetchHeaders,
      jsonParsed: state.jsonParsed,
      renderedAt: state.renderedAt,
      responseSummary: state.responseSummary ?? {},
      payloadDecodedBytes: queryEntry?.decodedBodySize ?? 0,
      payloadEncodedBytes: queryEntry?.encodedBodySize ?? 0,
      payloadTransferBytes: queryEntry?.transferSize ?? 0,
    };
  });
}

async function measurePagination(page: Page): Promise<RowCountResult["pagination"]> {
  const domRowsPage1 = await page
    .locator('table[aria-label="Query Results Grid"] tbody tr')
    .count();
  const result = await page.evaluate(() => {
    return new Promise<{
      nextPageLatencyMs: number;
      firstId: string | null;
      domRows: number;
    }>((resolve) => {
      const start = performance.now();
      const button = document.querySelector(
        'button[aria-label="Next Page"]',
      ) as HTMLButtonElement | null;
      let observer: MutationObserver | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const firstCell = () =>
        document.querySelector('tr[data-row-index="0"] td[data-column="id"]');
      const check = () => firstCell()?.textContent?.trim() === "51";
      const finish = (ok: boolean) => {
        observer?.disconnect();
        if (timer) clearTimeout(timer);
        const firstId = ok ? (firstCell()?.textContent?.trim() ?? null) : null;
        const domRows = document.querySelectorAll(
          'table[aria-label="Query Results Grid"] tbody tr',
        ).length;
        resolve({
          nextPageLatencyMs: performance.now() - start,
          firstId,
          domRows,
        });
      };
      if (!button || button.disabled) {
        finish(false);
        return;
      }
      observer = new MutationObserver(() => {
        if (check()) finish(true);
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      timer = setTimeout(() => finish(check()), 30_000);
      button.click();
      if (check()) finish(true);
    });
  });
  return {
    pageSize: 50,
    domRowsPage1,
    domRowsPage2: result.domRows,
    nextPageLatencyMs: result.nextPageLatencyMs,
    firstIdOnPage2: result.firstId,
  };
}

async function measureUiStopCancellation(
  page: Page,
  rows: number,
): Promise<RowCountResult["uiStopCancellation"]> {
  await setEditorSql(
    page,
    `SELECT pg_sleep(0.001), id FROM p9_bench_rows WHERE id <= ${rows};`,
  );
  const result = await page.evaluate(() => {
    return new Promise<{ clickToIdleMs: number; idleConfirmed: boolean }>((resolve) => {
      const waitUntil = (predicate: () => boolean, timeoutMs: number): Promise<boolean> =>
        new Promise((resolveWait) => {
          const started = performance.now();
          const check = () => {
            if (predicate()) return resolveWait(true);
            if (performance.now() - started >= timeoutMs) return resolveWait(false);
            setTimeout(check, 5);
          };
          check();
        });

      const runButton = Array.from(
        document.querySelectorAll<HTMLButtonElement>('[data-testid="sql-editor"] button'),
      ).find((b) => b.textContent?.trim() === "Run");
      if (!runButton) {
        resolve({ clickToIdleMs: -1, idleConfirmed: false });
        return;
      }
      runButton.click();
      void waitUntil(
        () => document.body.textContent?.includes("Executing query...") ?? false,
        10_000,
      ).then(async (started) => {
        if (!started) {
          resolve({ clickToIdleMs: -1, idleConfirmed: false });
          return;
        }
        await new Promise((r) => setTimeout(r, 300));
        const stopButton = document.querySelector<HTMLButtonElement>(
          'button[aria-label="Stop Execution"]:not([disabled])',
        );
        if (!stopButton) {
          resolve({ clickToIdleMs: -1, idleConfirmed: false });
          return;
        }
        const stopAt = performance.now();
        stopButton.click();
        const idle = await waitUntil(
          () => !(document.body.textContent?.includes("Executing query...") ?? false),
          10_000,
        );
        resolve({
          clickToIdleMs: performance.now() - stopAt,
          idleConfirmed: idle,
        });
      });
    });
  });
  await page.waitForTimeout(500);
  return result;
}

async function measureBackendCancellation(
  page: Page,
  rows: number,
): Promise<RowCountResult["backendCancellation"]> {
  return page.evaluate(async (rowCount) => {
    const raw = localStorage.getItem("datagrip-connections");
    if (!raw) throw new Error("missing persisted connection state");
    const parsed = JSON.parse(raw) as {
      state: { connections: Array<{ id: string }> };
    };
    const connectionId = parsed.state.connections[0]?.id;
    if (!connectionId) throw new Error("missing connection id");
    const executionId = `bench-cancel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const sql = `SELECT pg_sleep(0.001), id FROM p9_bench_rows WHERE id <= ${rowCount};`;
    const startedAt = performance.now();
    const queryPromise = fetch("/api/db/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        connectionId,
        database: "dg_main",
        schema: "public",
        sql,
        executionId,
        timeoutMs: 60_000,
      }),
    }).then(async (res) => ({
      status: res.status,
      body: (await res.json()) as { ok?: boolean; error?: string },
    }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    const cancelStart = performance.now();
    const cancelResponse = await fetch("/api/db/query/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ executionId }),
    });
    const cancelBody = (await cancelResponse.json()) as {
      ok?: boolean;
      message?: string;
    };
    const cancelAckAt = performance.now();
    const queryResult = await queryPromise;
    const queryDoneAt = performance.now();
    return {
      waitBeforeCancelMs: cancelStart - startedAt,
      cancelAckMs: cancelAckAt - cancelStart,
      querySettledAfterCancelMs: queryDoneAt - cancelStart,
      queryTotalMs: queryDoneAt - startedAt,
      cancelHttpStatus: cancelResponse.status,
      cancelOk: Boolean(cancelBody.ok),
      cancelMessage: cancelBody.message ?? null,
      queryHttpStatus: queryResult.status,
      queryError: queryResult.body.error ?? null,
      cancelledCorrectly:
        queryResult.status === 400 &&
        typeof queryResult.body.error === "string" &&
        /cancelled by user/i.test(queryResult.body.error),
    };
  }, rows);
}

async function benchmarkRowCount(rows: number): Promise<RowCountResult> {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  try {
    log(`Connecting for ${rows.toLocaleString()} rows`);
    await connectViaUi(page, `Benchmark PG ${rows} ${Date.now()}`);

    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    await cdp.send("HeapProfiler.enable");
    const heapUsed = async (): Promise<number> => {
      const usage = await cdp.send("Runtime.getHeapUsage");
      return Math.round(usage.usedSize);
    };
    const baselineBeforeGcBytes = await heapUsed();
    await cdp.send("HeapProfiler.collectGarbage");
    const baselineAfterGcBytes = await heapUsed();

    await instrumentPage(page);
    await setEditorSql(
      page,
      `SELECT id, label, amount, active, created_at FROM p9_bench_rows WHERE id <= ${rows} ORDER BY id;`,
    );

    const responsePromise = page.waitForResponse(
      (r) => r.url().endsWith("/api/db/query") && r.request().method() === "POST",
      { timeout: 180_000 },
    );
    await page
      .getByTestId("sql-editor")
      .getByRole("button", { name: "Run", exact: true })
      .click();
    const response = await responsePromise;
    if (response.status() !== 200) {
      throw new Error(`Query for ${rows} rows failed with HTTP ${response.status()}`);
    }
    await page.waitForFunction(
      () =>
        Boolean(
          (
            window as unknown as {
              __datagripBench?: { renderedAt?: number };
            }
          ).__datagripBench?.renderedAt,
        ),
      undefined,
      { timeout: 180_000 },
    );
    const phase = await readPhaseState(page);
    const summary = phase.responseSummary;
    if (!summary.ok || !summary.result) {
      throw new Error(
        `Query for ${rows} rows failed: ${summary.error ?? "unknown error"}`,
      );
    }
    if (phase.payloadDecodedBytes <= 0) {
      throw new Error(`Resource Timing returned no payload size for ${rows} rows`);
    }
    const payloadBytes = phase.payloadDecodedBytes;
    const payloadEncodedBytes = phase.payloadEncodedBytes;
    const afterRenderBeforeGcBytes = await heapUsed();
    await cdp.send("HeapProfiler.collectGarbage");
    const afterRenderAfterGcBytes = await heapUsed();

    const pagination = await measurePagination(page);
    const uiStopCancellation = await measureUiStopCancellation(page, rows);
    const backendCancellation = await measureBackendCancellation(page, rows);

    return {
      rows,
      requestedRows: rows,
      queryRowsReturned: summary.result.rowCount ?? 0,
      hasMoreOnFirstPage: Boolean(summary.result.hasMore),
      serverQueryMs: summary.result.executionTimeMs ?? 0,
      payloadBytes,
      payloadMiB: Number((payloadBytes / (1024 * 1024)).toFixed(2)),
      payloadEncodedBytes,
      payloadEncodedMiB: Number((payloadEncodedBytes / (1024 * 1024)).toFixed(2)),
      browserApiMs: Number((phase.jsonParsed - phase.fetchStart).toFixed(1)),
      browserHeadersMs: Number((phase.fetchHeaders - phase.fetchStart).toFixed(1)),
      browserBodyParseMs: Number((phase.jsonParsed - phase.fetchHeaders).toFixed(1)),
      browserRenderMs: Number((phase.renderedAt - phase.jsonParsed).toFixed(1)),
      browserTotalToRenderedMs: Number((phase.renderedAt - phase.fetchStart).toFixed(1)),
      pagination: {
        pageSize: pagination.pageSize,
        domRowsPage1: pagination.domRowsPage1,
        domRowsPage2: pagination.domRowsPage2,
        nextPageLatencyMs: Number(pagination.nextPageLatencyMs.toFixed(1)),
        firstIdOnPage2: pagination.firstIdOnPage2,
      },
      browserMemory: {
        baselineBeforeGcBytes,
        baselineAfterGcBytes,
        afterRenderBeforeGcBytes,
        afterRenderAfterGcBytes,
      },
      uiStopCancellation: {
        clickToIdleMs: Number(uiStopCancellation.clickToIdleMs.toFixed(1)),
        idleConfirmed: uiStopCancellation.idleConfirmed,
      },
      backendCancellation: {
        ...backendCancellation,
        waitBeforeCancelMs: Number(backendCancellation.waitBeforeCancelMs.toFixed(1)),
        cancelAckMs: Number(backendCancellation.cancelAckMs.toFixed(1)),
        querySettledAfterCancelMs: Number(
          backendCancellation.querySettledAfterCancelMs.toFixed(1),
        ),
        queryTotalMs: Number(backendCancellation.queryTotalMs.toFixed(1)),
      },
    };
  } finally {
    await context.close();
    await browser.close();
  }
}

async function main(): Promise<void> {
  seedBenchmarkTable();

  const server = spawn(process.execPath, ["run", "start", "--", "-p", String(PORT)], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      ALLOWED_DB_HOSTS: "127.0.0.1,localhost",
      DATAGRIP_DEPLOYMENT_MODE: "single-instance",
    },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  let serverLog = "";
  server.stdout?.on("data", (chunk: Buffer) => {
    serverLog += chunk.toString();
  });
  server.stderr?.on("data", (chunk: Buffer) => {
    serverLog += chunk.toString();
  });

  const results: RowCountResult[] = [];
  try {
    await waitForServer();
    log(`Production server ready at ${BASE_URL}`);
    for (const rows of ROW_COUNTS) {
      const started = performance.now();
      const result = await benchmarkRowCount(rows);
      results.push(result);
      log(
        `${rows.toLocaleString()} requested rows (page ${result.queryRowsReturned} rows, hasMore=${result.hasMoreOnFirstPage}): ` +
          `server ${result.serverQueryMs}ms, payload ${result.payloadMiB} MiB ` +
          `(encoded ${result.payloadEncodedMiB} MiB), ` +
          `browser ${result.browserTotalToRenderedMs}ms, render ${result.browserRenderMs}ms, ` +
          `heap after GC ${result.browserMemory.afterRenderAfterGcBytes.toLocaleString()} B ` +
          `(${Math.round(performance.now() - started)}ms total)`,
      );
    }
  } catch (error) {
    if (serverLog) {
      process.stderr.write(serverLog);
    }
    throw error;
  } finally {
    if (server.pid) {
      try {
        process.kill(-server.pid, "SIGTERM");
      } catch {
        // already exited
      }
    }
  }

  const output = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    postgresFixture: {
      container: PG_CONTAINER,
      host: PG.host,
      port: PG.port,
      database: PG.database,
      engine: "PostgreSQL 18",
    },
    harness: "scripts/benchmark-database-performance.ts",
    measurementNotes: {
      browser: "Chromium headless via Playwright, viewport 1440x900",
      memory:
        "Chrome DevTools Protocol Runtime.getHeapUsage usedSize (JS heap), before/after forced GC",
      browserTimings:
        "In-page performance.now() instrumentation around fetch/Response.json and first-page render",
      serverQueryMs:
        "Backend result.executionTimeMs as returned by /api/db/query (server-side page query)",
      queryRows:
        "requestedRows is the WHERE id <= N row count; queryRowsReturned is the server-paginated first page (default result page size 50)",
      payloadBytes:
        "Uncompressed /api/db/query JSON response bytes for the server-paginated page from browser Resource Timing decodedBodySize",
      payloadEncodedBytes:
        "Compressed/wire body bytes reported by browser Resource Timing encodedBodySize",
      pagination:
        "50-row server page; Next Page click to offset 50 row mutation observed (row index 0 id=51), including API round trip",
    },
    results,
  };
  writeFileSync(OUTPUT_FILE, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  log(`Wrote ${OUTPUT_FILE}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
