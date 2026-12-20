import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180000,
  expect: { timeout: 30000 },
  outputDir: "e2e-results",
  reporter: [["list", { printSteps: true }], ["html", { outputFolder: "e2e-report", open: "never" }], ["json", { outputFile: "e2e-results/results.json" }]],
  use: {
    baseURL: "http://127.0.0.1:3100",
    browserName: "chromium",
    channel: process.platform === "win32" ? "msedge" : undefined,
    viewport: { width: 1440, height: 1000 },
    launchOptions: { slowMo: Number(process.env.E2E_SLOW_MO || 100) },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "on",
    actionTimeout: 30000,
    navigationTimeout: 60000,
  },
  webServer: [
    {
      command: "node tests/e2e/start-backend.mjs",
      url: "http://127.0.0.1:8010/__e2e/health",
      reuseExistingServer: false,
      timeout: 120000,
    },
    {
      command: "node tests/e2e/start-frontend.mjs",
      url: "http://127.0.0.1:3100/auth/login",
      reuseExistingServer: false,
      timeout: 240000,
      env: {
        NEXT_PUBLIC_API_BASE_URL: "http://127.0.0.1:8010/api",
        NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION: "false",
        NEXT_DIST_DIR: ".next-e2e",
      },
    },
  ],
});
