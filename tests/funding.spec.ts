import { expect, test, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const proofDir = process.env.RETAINFLOW_BROWSER_PROOF || "docs/PROOF/phase2";

test("separate browser users lock, release and refund Canton test units", async ({
  browser,
}) => {
  const check = expect.configure({ timeout: 60000 });
  const local = process.env.RETAINFLOW_LOCAL_DIR || ".local";
  const passwords = JSON.parse(
    await readFile(path.join(local, "demo-passwords.json"), "utf8"),
  );
  const client = await browser.newPage();
  const worker = await browser.newPage();
  for (const page of [client, worker]) page.setDefaultTimeout(60000);
  const updates: Array<{ action: string; updateId: string; offset: string }> =
    [];
  const errors: string[] = [];
  const project = "Funded painting rehearsal " + Date.now();

  async function signIn(page: Page, role: "client" | "contractor") {
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/", { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.getByLabel("Account", { exact: true }).selectOption(role);
    await page.getByLabel("Password", { exact: true }).fill(passwords[role]);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await check(
      page.getByText("Canton connected", { exact: true }),
    ).toBeVisible();
  }

  async function refresh(page: Page) {
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await check(page.locator("#workspace")).toHaveAttribute(
      "aria-busy",
      "false",
    );
  }

  async function commit(page: Page, action: string, endpoint = "funding") {
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/" + endpoint) &&
          r.request().method() === "POST",
      ),
      page.getByRole("button", { name: action, exact: true }).click(),
    ]);
    const { updateId, offset, code } = await response.json();
    expect(response.status(), code ? `${action} (${code})` : action).toBe(200);
    expect(updateId).toMatch(/^[0-9a-f]{64,}$/);
    updates.push({ action, updateId, offset });
    await check(page.locator("#workspace")).toHaveAttribute(
      "aria-busy",
      "false",
    );
  }

  const panel = (page: Page) =>
    page.getByRole("region", { name: "Milestone payment protection" });
  const snapshot = async (page: Page) => {
    const response = await page.request.get("/api/funding");
    expect(response.ok()).toBe(true);
    return response.json();
  };
  const milestone = (page: Page, title: string) =>
    page.getByRole("button", { name: new RegExp("\\b" + title + " ") }).click();

  await signIn(client, "client");
  await signIn(worker, "contractor");
  const initialClient = await snapshot(client);
  const initialWorker = await snapshot(worker);
  await client
    .getByRole("button", { name: "New agreement", exact: true })
    .click();
  await client.getByRole("button", { name: "Load fictional example" }).click();
  await client.getByLabel("Project name / reference").fill(project);
  await client.getByLabel("Use test milestone protection").check();
  await commit(client, "Create proposal and invite worker", "actions");
  await refresh(worker);
  await worker.getByRole("button", { name: new RegExp(project) }).click();
  await commit(worker, "Accept this agreement", "actions");
  await refresh(client);

  await expect(worker.getByLabel("Work evidence", { exact: true })).toHaveCount(
    0,
  );
  await commit(client, "Reserve 100 test units");
  await refresh(worker);
  await commit(worker, "Accept test funding");
  await expect(panel(worker)).toContainText("Test units funded and locked");
  await expect(
    panel(worker).getByRole("button", { name: /Release .* test units/ }),
  ).toHaveCount(0);
  await worker.getByLabel("Work evidence", { exact: true }).setInputFiles({
    name: "synthetic-funding-evidence.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "Synthetic painting completion for a Canton funding rehearsal.",
    ),
  });
  await worker
    .getByLabel("Completion notes", { exact: true })
    .fill("Synthetic preparation complete.");
  await commit(worker, "Submit work for review", "actions");
  await refresh(client);
  await commit(client, "Approve work", "actions");
  await refresh(worker);
  await commit(worker, "Release 100 test units to contractor");
  await expect(panel(worker)).toContainText("Test-token settlement confirmed");
  await expect(panel(worker)).toContainText("Your available test units");

  await refresh(client);
  await milestone(client, "Painting");
  await commit(client, "Reserve 100 test units");
  await refresh(worker);
  await milestone(worker, "Painting");
  await commit(worker, "Accept test funding");
  await refresh(client);
  await panel(client)
    .getByLabel("Refund request reason")
    .fill("Both parties are ending the synthetic painting milestone.");
  await commit(client, "Request joint refund");
  await expect(panel(client)).toContainText(
    "You cannot accept your own refund.",
  );
  await expect(
    panel(client).getByRole("button", { name: "Accept joint refund" }),
  ).toHaveCount(0);
  await refresh(worker);
  await commit(worker, "Accept joint refund");
  await expect(panel(worker)).toContainText("Test units refunded to client");

  const finalClient = await snapshot(client);
  const finalWorker = await snapshot(worker);
  expect(BigInt(finalClient.availableUnits)).toBe(
    BigInt(initialClient.availableUnits) - 100n,
  );
  expect(BigInt(finalWorker.availableUnits)).toBe(
    BigInt(initialWorker.availableUnits) + 100n,
  );
  expect(finalWorker.externalMoney.confirmedRealMoney).toBeNull();
  const newRows = finalWorker.rows.filter(
    (row: { origin: string }) =>
      !initialWorker.rows.some(
        (initial: { origin: string }) => initial.origin === row.origin,
      ),
  );
  expect(newRows.map((row: { state: string }) => row.state)).toEqual([
    "TestTokensReleased",
    "TestFundsRefunded",
    "Unfunded",
  ]);

  await mkdir(proofDir, { recursive: true });
  for (const [size, width] of [
    ["desktop", 1440],
    ["tablet", 834],
    ["phone", 390],
  ] as const) {
    await worker.setViewportSize({ width, height: 1000 });
    await panel(worker).scrollIntoViewIfNeeded();
    expect(
      await worker.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await worker.screenshot({
      path: path.join(proofDir, "funding-" + size + ".png"),
    });
  }
  expect(errors).toEqual([]);
  await writeFile(
    path.join(proofDir, "browser-funding-ledger.json"),
    JSON.stringify(
      {
        environment: finalWorker.environment,
        asset: finalWorker.asset,
        verifiedAt: finalWorker.verifiedAt,
        updateIds: updates,
        finalClientUnits: finalClient.availableUnits,
        finalWorkerUnits: finalWorker.availableUnits,
        milestones: newRows.map(({ milestoneIndex, state, receipt }: any) => ({
          milestoneIndex,
          state,
          receiptContractId: receipt?.contractId ?? null,
          recipientHoldingId: receipt?.createArgument.holding ?? null,
        })),
      },
      null,
      2,
    ) + "\n",
  );
});
