import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: "http://127.0.0.1:3000",
    headless: true,
  },
  webServer: {
    command: "/home/farhan/.bun/bin/bun run start -- -p 3000",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      ALLOWED_DB_HOSTS: "127.0.0.1,localhost",
      DATAGRIP_DEPLOYMENT_MODE: "single-instance",
    },
  },
});
