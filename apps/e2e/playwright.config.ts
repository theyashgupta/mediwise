import { defineConfig, devices } from "@playwright/test";
import { apiEnv, apiPort, nativeOrigin, shellOrigin, webEnv, webOrigin } from "./local-env";

const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: "tests",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: ci,
  retries: 0,
  workers: 1,
  reporter: ci ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: webOrigin,
    locale: "en-GB",
    testIdAttribute: "data-testid",
    actionTimeout: 15_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command:
        "pnpm --filter @mediwise/api db:migrate && pnpm --filter @mediwise/api exec tsx --conditions=development --env-file-if-exists=.env src/index.ts",
      url: `http://localhost:${apiPort}/health`,
      env: apiEnv,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `pnpm --filter @mediwise/web exec vite --port ${new URL(webOrigin).port} --strictPort`,
      url: webOrigin,
      env: { ...webEnv, NODE_ENV: "development" },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `pnpm turbo run build --filter @mediwise/web && pnpm --filter @mediwise/web exec vite preview --port ${new URL(shellOrigin).port} --strictPort`,
      url: shellOrigin,
      env: { ...webEnv, VITE_APP_ORIGIN: shellOrigin },
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: `pnpm turbo run build:native --filter @mediwise/web && pnpm --filter @mediwise/web exec vite preview -m native --port ${new URL(nativeOrigin).port} --strictPort`,
      url: nativeOrigin,
      env: webEnv,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
