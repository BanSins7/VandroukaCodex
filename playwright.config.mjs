import { defineConfig, devices } from "@playwright/test";
import "./qa/env/load-runtime.mjs";
import { assertQaServiceUrl } from "./qa/env/safety.mjs";

const baseURL = assertQaServiceUrl(process.env.QA_BASE_URL || "http://127.0.0.1:3100", "QA_BASE_URL", ["http:"]);
const runId = process.env.QA_RUN_ID || new Date().toISOString().replace(/[:.]/g, "-");
process.env.QA_RUN_ID = runId;
const artifactRoot = `qa/artifacts/e2e-${runId}`;

export default defineConfig({
  testDir: "./qa/e2e",
  outputDir: `${artifactRoot}/playwright`,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  retries: 1,
  workers: process.env.CI ? 2 : 1,
  reporter: [["list"], ["./qa/e2e/summary-reporter.mjs"]],
  use: {
    baseURL,
    ignoreHTTPSErrors: false,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "chromium-1440", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "firefox-1024", use: { ...devices["Desktop Firefox"], viewport: { width: 1024, height: 768 } } },
    { name: "webkit-1440", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } } },
    { name: "ios-390", use: { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } } },
    { name: "android-360", use: { ...devices["Galaxy S9+"], viewport: { width: 360, height: 800 } } },
  ],
});
