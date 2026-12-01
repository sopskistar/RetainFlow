import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const local = process.env.RETAINFLOW_LOCAL_DIR || ".local";
const proofDir = process.env.RETAINFLOW_BROWSER_PROOF || "docs/PROOF";
const passwords = JSON.parse(
  readFileSync(path.join(local, "demo-passwords.json"), "utf8"),
);
const proof = path.join(proofDir, "screenshots");
const events: unknown[] = [];
const jsErrors: string[] = [];
async function signIn(page: Page, role: "client" | "contractor") {
  await page.goto("/");
  await page.getByLabel("Account", { exact: true }).selectOption(role);
  await page.getByLabel("Password", { exact: true }).fill(passwords[role]);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your painting jobs", exact: true }),
  ).toBeVisible();
}
async function refreshed(page: Page) {
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/contracts") && r.request().method() === "GET",
    ),
    page.getByRole("button", { name: "Refresh", exact: true }).click(),
  ]);
  await expect(
    page.getByRole("button", { name: "Refresh", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByText("Canton connected", { exact: true }),
  ).toBeVisible();
  await expect(page.locator("#workspace")).toHaveAttribute(
    "aria-busy",
    "false",
  );
}
async function committed(page: Page, name: string) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/actions") && r.request().method() === "POST",
      { timeout: 65000 },
    ),
    page.getByRole("button", { name, exact: true }).click(),
  ]);
  expect(response.status()).toBe(200);
  await expect(page.locator("#workspace")).toHaveAttribute(
    "aria-busy",
    "false",
  );
}
test("separate authenticated users complete a real Canton painting workflow", async ({
  browser,
}) => {
  await mkdir(proof, { recursive: true });
  const ownerContext = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      reducedMotion: "reduce",
    }),
    workerContext = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      reducedMotion: "reduce",
    });
  const owner = await ownerContext.newPage(),
    worker = await workerContext.newPage();
  ownerContext.setDefaultTimeout(20000);
  workerContext.setDefaultTimeout(20000);
  for (const page of [owner, worker])
    page.on("pageerror", (error) => {
      jsErrors.push(error.message);
      void writeFile(
        path.join(local, "browser-js-error.txt"),
        error.stack || error.message,
      );
    });
  for (const page of [owner, worker])
    page.on("response", async (r) => {
      if (r.url().endsWith("/api/actions") && r.status() === 200) {
        const result = await r.json();
        events.push(result);
        await writeFile(
          path.join(proofDir, "browser-ledger-updates.json"),
          JSON.stringify(events, null, 2) + "\n",
        );
      }
    });
  await signIn(owner, "client");
  await expect(
    owner.getByText("Canton connected", { exact: true }),
  ).toBeVisible();
  await owner
    .getByRole("button", { name: "New agreement", exact: true })
    .click();
  await owner.getByRole("button", { name: "Load fictional example" }).click();
  const project = "Painting rehearsal " + Date.now();
  await owner.getByLabel("Project name / reference").fill(project);
  await committed(owner, "Create proposal and invite worker");
  await expect(
    owner.getByRole("heading", { name: project, exact: true }),
  ).toBeVisible();
  await signIn(worker, "contractor");
  await expect(async () => {
    await refreshed(worker);
    await expect(
      worker.getByRole("button", { name: new RegExp(project) }),
    ).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 60000 });
  await worker.getByRole("button", { name: new RegExp(project) }).click();
  await committed(worker, "Accept this agreement");
  await expect(
    worker.getByText("Bilateral agreement active", { exact: true }),
  ).toBeVisible();
  await refreshed(owner);
  await owner.getByRole("button", { name: "Propose changed terms" }).click();
  await owner
    .getByLabel("Scope of work", { exact: true })
    .fill(
      "Fictional amended rehearsal: paint one room at the client’s own property. Both parties must accept.",
    );
  await owner
    .getByLabel("Reason for this change")
    .fill("Synthetic change request for the joint-consent test");
  await committed(owner, "Propose amended terms");
  await expect(
    owner.getByText("You cannot accept your own proposal.", { exact: false }),
  ).toBeVisible();
  await refreshed(worker);
  await committed(worker, "Accept proposed decision");
  await refreshed(owner);
  const fixture = Buffer.from(
    "RetainFlow synthetic work-evidence fixture. No property photo or money transfer.",
  );
  for (let i = 0; i < 3; i++) {
    const title = ["Preparation", "Painting", "Inspection"][i];
    await worker
      .getByRole("button", { name: new RegExp(title + " Ready for work") })
      .click();
    await worker.getByLabel("Work evidence", { exact: true }).setInputFiles({
      name: "synthetic-evidence.txt",
      mimeType: "text/plain",
      buffer: fixture,
    });
    await worker
      .getByLabel("Completion notes", { exact: true })
      .fill("Synthetic completion claim for " + title);
    await committed(worker, "Submit work for review");
    await expect(
      worker.getByText("Awaiting review", { exact: true }).last(),
    ).toBeVisible();
    await refreshed(owner);
    await owner
      .getByRole("button", { name: new RegExp(title + " Awaiting review") })
      .click();
    if (i === 0) {
      await owner.screenshot({
        path: proof + "/desktop-work-review.png",
        fullPage: true,
      });
      await owner.setViewportSize({ width: 834, height: 1112 });
      await owner.screenshot({
        path: proof + "/tablet-work-review.png",
        fullPage: true,
      });
      await owner.setViewportSize({ width: 390, height: 844 });
      await owner.screenshot({
        path: proof + "/mobile-work-review.png",
        fullPage: true,
      });
      expect(
        await owner.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await owner.setViewportSize({ width: 1440, height: 1000 });
      const [download] = await Promise.all([
        owner.waitForEvent("download"),
        owner.getByRole("link", { name: "Download private evidence" }).click(),
      ]);
      const downloaded = await download.path();
      expect(
        createHash("sha256")
          .update(await readFile(downloaded!))
          .digest("hex"),
      ).toBe(createHash("sha256").update(fixture).digest("hex"));
      await owner
        .getByLabel("Correction or dispute reason", { exact: true })
        .fill("Synthetic correction: sand the window reveal.");
      await committed(owner, "Request correction");
      await refreshed(worker);
      await worker.getByLabel("Work evidence", { exact: true }).setInputFiles({
        name: "synthetic-revision.txt",
        mimeType: "text/plain",
        buffer: fixture,
      });
      await worker
        .getByLabel("Completion notes", { exact: true })
        .fill("Synthetic correction submitted");
      await committed(worker, "Submit work for review");
      await refreshed(owner);
      await owner
        .getByLabel("Correction or dispute reason", { exact: true })
        .fill("Synthetic dispute: inspect coverage together.");
      await committed(owner, "Open dispute");
      await refreshed(worker);
      await worker
        .getByLabel("Response or proposed resolution", { exact: true })
        .fill("Synthetic joint inspection; propose approval.");
      await committed(worker, "Record response");
      await worker
        .getByLabel("Response or proposed resolution", { exact: true })
        .fill("Synthetic joint inspection accepted");
      await committed(worker, "Propose resolution");
      await refreshed(owner);
      await committed(owner, "Accept proposed decision");
    } else await committed(owner, "Approve work");
    await owner
      .getByLabel("External payment reference", { exact: true })
      .fill("REHEARSAL-NO-MONEY-MOVED");
    await committed(owner, "Record payment report");
    await refreshed(worker);
    await worker
      .getByRole("button", {
        name: new RegExp(title + " Payment self-reported"),
      })
      .click();
    await committed(worker, "Acknowledge payment");
    await refreshed(owner);
  }
  await committed(owner, "Propose job closure");
  await refreshed(worker);
  await committed(worker, "Accept proposed decision");
  await expect(
    worker.getByText("Job closed by both parties", { exact: true }),
  ).toBeVisible();
  await worker
    .getByRole("button", { name: "View private audit trail" })
    .click();
  await expect(
    worker.getByRole("heading", { name: "Agreement history" }),
  ).toBeVisible();
  await worker.screenshot({
    path: proof + "/desktop-private-audit.png",
    fullPage: true,
  });
  const [auditDownload] = await Promise.all([
    worker.waitForEvent("download"),
    worker.getByRole("button", { name: "Export private audit" }).click(),
  ]);
  expect(
    (await readFile((await auditDownload.path())!, "utf8")).includes(
      "REHEARSAL-NO-MONEY-MOVED",
    ),
  ).toBe(true);
  expect(events.length).toBeGreaterThanOrEqual(23);
  expect(jsErrors).toEqual([]);
  await writeFile(
    path.join(proofDir, "browser-ledger-updates.json"),
    JSON.stringify(events, null, 2) + "\n",
  );
  await ownerContext.close();
  await workerContext.close();
});
