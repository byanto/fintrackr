import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;

/** The journeys run against the production build, without a backend. */
export default defineConfig({
  testDir: "e2e",
  // A flaky journey is fixed, never retried.
  retries: 0,
  forbidOnly: process.env.CI !== undefined,
  workers: 1,
  reporter: process.env.CI === undefined ? "list" : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `pnpm build && pnpm preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
});
