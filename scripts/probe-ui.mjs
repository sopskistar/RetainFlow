import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";
const browser = await chromium.launch({
  executablePath:
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
    "/home/sopski/.cache/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-linux64/chrome-headless-shell",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }),
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto("http://127.0.0.1:3150", {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page
    .getByLabel("Account", { exact: true })
    .waitFor({ timeout: 15000 })
    .catch((e) => errors.push(e.message));
  await page.screenshot({
    path: ".local/ui-startup.png",
    fullPage: true,
    timeout: 15000,
  });
  const result = {
    browser: browser.version(),
    errors,
    text: (await page.locator("body").innerText()).slice(0, 4000),
  };
  await writeFile(
    "docs/PROOF/browser-startup.json",
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
