import { defineConfig, devices } from "@playwright/test";

const crossBrowserSpecs = [
  "**/datagrip.spec.ts",
  "**/cross-browser.spec.ts",
  "**/responsive.spec.ts",
  "**/accessibility.spec.ts",
];

const WEB_PORT = process.env.E2E_WEB_PORT || "3000";
const WEB_BASE_URL = `http://127.0.0.1:${WEB_PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }], ["line"]] : "line",
  use: {
    baseURL: WEB_BASE_URL,
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "bun --cwd ../api start",
      url: "http://127.0.0.1:4000/health/ready",
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        HOST: "127.0.0.1",
        PORT: "4000",
        DATAGRIP_DEPLOYMENT_MODE: process.env.REDIS_URL
          ? "distributed"
          : "single-instance",
        DATAGRIP_CORS_ORIGINS: `${WEB_BASE_URL},http://localhost:${WEB_PORT},http://127.0.0.1:3000,http://localhost:3000`,
        ...(process.env.REDIS_URL ? { REDIS_URL: process.env.REDIS_URL } : {}),
      },
    },
    {
      command: `bun run start -- -p ${WEB_PORT}`,
      url: WEB_BASE_URL,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:4000",
      },
    },
  ],
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "firefox",
      testMatch: crossBrowserSpecs,
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "webkit",
      testMatch: crossBrowserSpecs,
      use: { ...devices["Desktop Safari"] },
    },
  ],
});
