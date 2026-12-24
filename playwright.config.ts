import { defineConfig, devices } from "@playwright/test";

const crossBrowserSpecs = [
  "**/datagrip.spec.ts",
  "**/cross-browser.spec.ts",
  "**/responsive.spec.ts",
  "**/accessibility.spec.ts",
];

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
    baseURL: "http://127.0.0.1:3000",
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "bun run start -- -p 3000",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATAGRIP_DEPLOYMENT_MODE: "single-instance",
    },
  },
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
