import { defineConfig, devices } from "@playwright/test";
import path from "node:path";
import { existsSync } from "node:fs";
// Same cache for interactive PowerShell and sandboxed test runs on this machine.
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.resolve(".cache/ms-playwright");
// Official Playwright channels avoid requiring a second browser download locally.
// Linux/CI keeps bundled Chromium unless explicitly configured otherwise.
const channel = process.env.ATLAS_BROWSER_CHANNEL ?? (
  process.platform === "win32" && existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe")
    ? "chrome" : undefined
);
export default defineConfig({
  timeout: 90000,
  expect: { timeout: 15000 },
  testDir: "./tests/e2e",
  use: { baseURL: "http://127.0.0.1:3100", trace: "retain-on-failure", channel },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }, { name: "tablet", use: { ...devices["iPad (gen 7)"], defaultBrowserType: "chromium" } }],
  webServer: {
    command: "npm run dev -- --port 3100",
    url: "http://127.0.0.1:3100",
    env: { ATLAS_E2E: "1" },
    reuseExistingServer: false,
    timeout: 120000,
  },
});
