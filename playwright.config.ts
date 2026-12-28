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
const port = Number(process.env.ATLAS_E2E_PORT??3100);
if(!Number.isInteger(port)||port<1024||port>65535) throw new Error("Invalid ATLAS_E2E_PORT");
const baseURL = `http://127.0.0.1:${port}`;
const serverMode = process.env.ATLAS_E2E_SERVER ?? "production";
if (!["production", "development"].includes(serverMode)) throw new Error("Invalid ATLAS_E2E_SERVER");
const development = serverMode === "development";
export default defineConfig({
  // Auth policy tests change global settings in the isolated test database.
  workers:1,
  timeout: 90000,
  expect: { timeout: 15000 },
  testDir: "./tests/e2e",
  use: { baseURL, trace: "retain-on-failure", channel },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }, { name: "tablet", use: { ...devices["iPad (gen 7)"], defaultBrowserType: "chromium" } }],
  webServer: {
    // Test a fixed compiled application; dev recompilation/HMR can invalidate
    // Webpack route runtimes while the suite is loading other routes.
    command: process.env.ATLAS_E2E_PREBUILT==="1" && !development ? `npm run start -- --port ${port}` : development ? `npm run dev -- --port ${port}` : `npm run build && npm run start -- --port ${port}`,
    url: baseURL,
    env: { ATLAS_E2E: "1", ATLAS_E2E_PORT:String(port), NODE_ENV: development ? "development" : "production" },
    reuseExistingServer: false,
    timeout: development ? 120000 : 600000,
  },
});
