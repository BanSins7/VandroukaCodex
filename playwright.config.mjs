import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.QA_BASE_URL || "https://beltripplanner.com";

export default defineConfig({
  testDir: "./qa/e2e",
  outputDir: "./qa/artifacts/playwright",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  retries: 1,
  workers: process.env.CI ? 2 : 1,
  reporter: [["list"], ["html", { outputFolder: "qa/artifacts/html", open: "never" }]],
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
    { name: "android-360", use: { ...devices["Galaxy S9+"], viewport: { width: 360, height: 800 } } }
  ]
});
