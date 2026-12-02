import { expect, test, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

test("separate browser users lock, release and refund Canton test units", async ({
  browser,
}) => {
  const check = expect.configure({ timeout: 60000 });
  const local = process.env.RETAINFLOW_LOCAL_DIR || ".local";
  const passwords = JSON.parse(
    await readFile(path.join(local, "demo-passwords.json"), "utf8"),
  );
  const readConfig = async () =>
    JSON.parse(await readFile(path.join(local, "demo.json"), "utf8"));
  const config = await readConfig();
  const roles = ["client", "contractor"] as const;
  type Role = (typeof roles)[number];
  const localnet = config.networkKind === "LocalNet";
  const proofDir =
    process.env.RETAINFLOW_BROWSER_PROOF ||
    (localnet ? "docs/PROOF/phase3" : "docs/PROOF/phase2");
  await mkdir(proofDir, { recursive: true });
  if (process.env.RETAINFLOW_REQUIRE_LOCALNET === "1")
    expect(
      localnet,
      "this proof requires independent LocalNet participants",
    ).toBe(true);

  async function participantRead(role: Role, route: string, body?: object) {
    const { ledgerUrl, token } = (await readConfig()).profiles[role];
    expect(ledgerUrl).toBe(
      role === "client" ? "http://127.0.0.1:23975" : "http://127.0.0.1:22975",
    );
    const response = await fetch(ledgerUrl + route, {
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(20000),
    });
    expect(response.status, `${role} ${route}`).toBe(200);
    return response.json();
  }

  const participants = localnet
    ? await Promise.all(
        roles.map(async (role) => ({
          role,
          party: config.profiles[role].party,
          participantId: (
            await participantRead(role, "/v2/parties/participant-id")
          ).participantId,
          beginOffset: (await participantRead(role, "/v2/state/ledger-end"))
            .offset,
        })),
      )
    : [];
  if (localnet) {
    for (const participant of participants)
      expect(participant.participantId).toBeTruthy();
    expect(new Set(participants.map((p) => p.participantId)).size).toBe(2);
    expect(new Set(participants.map((p) => p.party)).size).toBe(2);
  }
  async function participantUpdates(
    participant: (typeof participants)[number],
  ) {
    const { role, party, beginOffset } = participant;
    const { offset: endOffset } = await participantRead(
      role,
      "/v2/state/ledger-end",
    );
    if (BigInt(endOffset) <= BigInt(beginOffset))
      return { endOffset, updateIds: [] };
    const rows = await participantRead(role, "/v2/updates", {
      beginExclusive: beginOffset,
      endInclusive: endOffset,
      updateFormat: {
        includeTransactions: {
          eventFormat: { filtersByParty: { [party]: {} }, verbose: true },
          transactionShape: "TRANSACTION_SHAPE_ACS_DELTA",
        },
      },
    });
    const updateIds = [
      ...JSON.stringify(rows).matchAll(/"updateId":"([0-9a-f]+)"/g),
    ].map((match) => match[1]);
    return { endOffset, updateIds };
  }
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
    const participant = participants.find(
      ({ role }) => role === (page === client ? "client" : "contractor"),
    );
    const latest = updates.at(-1);
    if (participant && latest) {
      await expect
        .poll(
          async () => {
            try {
              return (await participantUpdates(participant)).updateIds.includes(
                latest.updateId,
              );
            } catch {
              return false;
            }
          },
          {
            message: `${participant.role} observes ${latest.action}`,
            timeout: 90000,
          },
        )
        .toBe(true);
    }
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
  const milestone = async (page: Page, title: string) => {
    const job = page
      .getByRole("complementary", { name: "Your private jobs" })
      .getByRole("button", { name: new RegExp("^" + project + " ") });
    await job.click();
    await page
      .locator(".milestone-list")
      .getByRole("button", { name: new RegExp("\\b" + title + " ") })
      .click();
    await check(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
  };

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
  await refresh(client);
  await expect(panel(client)).toContainText("Test units refunded to client");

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
  const clientRows = finalClient.rows.filter((row: { origin: string }) =>
    newRows.some((other: { origin: string }) => other.origin === row.origin),
  );
  expect(
    clientRows.map((row: any) => [row.state, row.receipt?.contractId]),
  ).toEqual(newRows.map((row: any) => [row.state, row.receipt?.contractId]));
  const participantProof = await Promise.all(
    participants.map(async (participant) => {
      const { endOffset, updateIds } = await participantUpdates(participant);
      for (const update of updates)
        expect(
          updateIds,
          `${participant.role} ledger view of ${update.action}`,
        ).toContain(update.updateId);
      return {
        ...participant,
        endOffset,
        updateIds: updates.map((update) => update.updateId),
      };
    }),
  );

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
        ...(localnet ? { participants: participantProof } : {}),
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
