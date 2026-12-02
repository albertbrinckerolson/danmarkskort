// Runs against the local dev server by default.
// Set BASE_URL to test a deployed preview, e.g.
//   BASE_URL=https://<user>.github.io/danmarkskort/pr-preview/pr-3/ npm run test:remote
import { defineConfig, devices } from "@playwright/test";

const remote = process.env.BASE_URL;

// Full Chromium (new headless) + software WebGL, so Google renders the *vector* map like real
// browsers do. The default headless shell falls back to raster tiles, which round fractional
// zooms and look different.
const chromiumVector = {
  channel: "chromium",
  launchOptions: { args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
};

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  // Software-rendered WebGL is CPU-heavy: more parallel browsers starve the map and cause timeouts.
  workers: 2,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: remote || "http://localhost:5173/",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, ...chromiumVector } },
    { name: "mobile", use: { ...devices["Pixel 7"], ...chromiumVector } },
    { name: "iphone", use: { ...devices["iPhone 14"] } }, // WebKit ≈ iOS Safari
  ],
  webServer: remote
    ? undefined
    : {
        command: "npx http-server site -p 5173 -c-1 -s",
        url: "http://localhost:5173/",
        reuseExistingServer: !process.env.CI,
      },
});
