import { defineConfig } from "@playwright/test";
import path from "node:path";
import { existsSync } from "node:fs";
const installed =
  "/home/sopski/.cache/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-linux64/chrome-headless-shell";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  timeout: 240000,
  workers: 1,
  retries: 0,
  expect: { timeout: 10000 },
  use: {
    baseURL: "http://127.0.0.1:3150",
    headless: true,
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
        (existsSync(installed) ? installed : undefined),
    },
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
    actionTimeout: 20000,
    navigationTimeout: 30000,
    trace: "off",
  },
  reporter: [
    ["list"],
    [
      "json",
      {
        outputFile: path.join(
          process.env.RETAINFLOW_BROWSER_PROOF || "docs/PROOF",
          "browser-results.json",
        ),
      },
    ],
  ],
});
