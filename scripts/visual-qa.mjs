import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
    "/home/sopski/.cache/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-linux64/chrome-headless-shell",
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
});
const page = await context.newPage(),
  errors = [],
  origin = "http://127.0.0.1:3150";
page.on("pageerror", (e) => errors.push(e.message));
const proof = {
  browser: browser.version(),
  status: "running",
  checks: [],
  errors,
};
try {
  await page.goto(origin);
  await page.getByLabel("Account", { exact: true }).waitFor();
  await page.screenshot({
    path: "docs/PROOF/screenshots/desktop-signin.png",
    fullPage: true,
  });
  const passwords = JSON.parse(
    await readFile(".local/demo-passwords.json", "utf8"),
  );
  const login = await context.request.post(origin + "/api/login", {
    headers: { Origin: origin },
    data: { role: "contractor", password: passwords.contractor },
  });
  assert.equal(login.status(), 200);
  const available = (
    await (await context.request.get(origin + "/api/contracts")).json()
  ).contracts;
  const unstarted = available.find(
    (c) =>
      c.templateId.endsWith(":Agreement") &&
      c.createArgument.progress.every((p) => p.stage === "Ready"),
  );
  if (unstarted) {
    await page.goto(
      origin + "/?view=jobs&job=" + encodeURIComponent(unstarted.contractId),
    );
    await page
      .getByRole("button", { name: "Propose changed terms", exact: true })
      .click();
    const draft =
      "Synthetic QA amendment draft; no ledger submission will be made.";
    await page.getByLabel("Scope of work", { exact: true }).fill(draft);
    await page
      .getByLabel("Reason for this change", { exact: true })
      .fill("Injected service-error recovery check");
    await page.route(
      "**/api/actions",
      (route) =>
        route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            error: "Injected local QA service error",
            code: "REQUEST_FAILED",
          }),
        }),
      { times: 1 },
    );
    await page
      .getByRole("button", { name: "Propose amended terms", exact: true })
      .click();
    await page
      .getByText("Injected local QA service error (REQUEST_FAILED)", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await page.getByLabel("Scope of work", { exact: true }).inputValue(),
      draft,
    );
    proof.checks.push({
      label: "Amendment draft retained after explicitly injected BFF 503",
      passed: true,
      ledgerSubmission: false,
    });
  } else
    proof.checks.push({
      label: "Amendment failure recovery",
      status: "not exercised; no pre-existing unstarted agreement",
    });
  const updates = JSON.parse(
    await readFile("docs/PROOF/browser-ledger-updates.json", "utf8"),
  );
  const closed = updates
    .at(-1)
    .events.map((e) => e.CreatedEvent)
    .find((e) => e?.templateId.endsWith(":ClosedJob"));
  assert(closed);
  await page.goto(
    origin + "/?view=audit&job=" + encodeURIComponent(closed.contractId),
  );
  await page
    .getByRole("heading", { name: "Agreement history", exact: true })
    .waitFor();
  await page.getByText("Canton connected", { exact: true }).waitFor();
  await page.keyboard.press("Tab");
  assert.match(
    await page.evaluate(() => document.activeElement.textContent),
    /Skip to workspace/,
  );
  proof.checks.push({
    label: "Keyboard skip link is first focus target",
    passed: true,
  });
  const decision = page.locator(".timeline details").first();
  assert(await decision.count());
  await decision.locator("summary").click();
  assert(await decision.locator("p").isVisible());
  await decision.locator("summary").click();
  proof.checks.push({
    label: "Full original decision record expands with native disclosure",
    passed: true,
  });
  for (const [name, width, height] of [
    ["desktop", 1440, 1000],
    ["tablet", 834, 1112],
    ["mobile", 390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    const noOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    );
    assert(noOverflow);
    if (name === "mobile")
      assert(
        await page
          .getByRole("combobox", { name: "Your private jobs", exact: true })
          .isVisible(),
      );
    await page.screenshot({
      path: `docs/PROOF/screenshots/${name}-private-audit.png`,
      fullPage: true,
    });
    proof.checks.push({
      label: `${name} audit viewport`,
      width,
      height,
      noHorizontalOverflow: noOverflow,
    });
  }
  const colors = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d");
    const rgb = (value) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const luminance = (values) =>
      values
        .map((v) => {
          v /= 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        })
        .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
    const body = getComputedStyle(document.body),
      subtle = getComputedStyle(document.querySelector(".subtle")),
      paper = body.backgroundColor;
    return [
      {
        label: "Body text on paper",
        foreground: body.color,
        background: paper,
      },
      {
        label: "Secondary text on paper",
        foreground: subtle.color,
        background: paper,
      },
    ].map((c) => {
      const a = luminance(rgb(c.foreground)),
        b = luminance(rgb(c.background));
      return {
        ...c,
        contrastRatio:
          Math.round(
            ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100,
          ) / 100,
      };
    });
  });
  for (const c of colors) assert(c.contrastRatio >= 4.5);
  proof.checks.push(...colors);
  assert.deepEqual(errors, []);
  proof.status = "passed";
} catch (error) {
  proof.status = "failed";
  proof.error = error.message;
  await writeFile(
    ".local/visual-qa-failure.txt",
    await page.locator("body").innerText(),
  );
  await page.screenshot({
    path: ".local/visual-qa-failure.png",
    fullPage: true,
  });
  throw error;
} finally {
  await writeFile(
    "docs/PROOF/visual-qa.json",
    JSON.stringify(proof, null, 2) + "\n",
  );
  await browser.close();
}
console.log(
  "Visual QA passed: genuine responsive audit captures, keyboard entry, disclosures, sampled contrast and no browser JS errors.",
);
