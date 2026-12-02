import path from "node:path";
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
const local = process.env.RETAINFLOW_LOCAL_DIR || ".local";
const proofDir = process.env.RETAINFLOW_BROWSER_PROOF || "docs/PROOF";
const passwords = JSON.parse(
  readFileSync(path.join(local, "demo-passwords.json"), "utf8"),
);
const config = JSON.parse(readFileSync(path.join(local, "demo.json"), "utf8"));
test("BFF rejects forgery and CSRF, preserves command replay and protects evidence", async ({
  playwright,
}) => {
  await mkdir(proofDir, { recursive: true });
  const origin = "http://127.0.0.1:3150";
  const client = await playwright.request.newContext({ baseURL: origin });
  const worker = await playwright.request.newContext({ baseURL: origin });
  const anonymous = await playwright.request.newContext({ baseURL: origin });
  const checks: unknown[] = [];
  async function status(label: string, response: any, expected: number) {
    checks.push({ label, status: response.status(), expected });
    expect(response.status()).toBe(expected);
    return response;
  }
  try {
    await status(
      "Anonymous contracts denied",
      await anonymous.get("/api/contracts"),
      401,
    );
    await status(
      "Anonymous evidence denied",
      await anonymous.get("/api/evidence/00000000-0000-0000-0000-000000000000"),
      401,
    );
    await status(
      "Missing Origin denied",
      await client.post("/api/login", { data: {} }),
      403,
    );
    await status(
      "Foreign Origin denied",
      await client.post("/api/login", {
        headers: { Origin: "https://example.com" },
        data: {},
      }),
      403,
    );
    await status(
      "Client login",
      await client.post("/api/login", {
        headers: { Origin: origin },
        data: { role: "client", password: passwords.client },
      }),
      200,
    );
    await status(
      "Worker login",
      await worker.post("/api/login", {
        headers: { Origin: origin },
        data: { role: "contractor", password: passwords.contractor },
      }),
      200,
    );
    const me = await client.get("/api/me");
    expect(me.headers()["cache-control"]).toBe("no-store");
    expect((await me.json()).party).toBe(config.profiles.client.party);
    checks.push({
      label: "Private response has no-store and correct party",
      passed: true,
    });
    const input = {
      operation: "create",
      commandId: crypto.randomUUID(),
      actAs: [config.profiles.contractor.party],
      party: config.profiles.contractor.party,
      terms: {
        projectId: "Synthetic API security rehearsal",
        scope: "Fictional painting at client-owned property",
        materialsResponsibility: "Client provides paint",
        laborResponsibility: "Worker supplies labor",
        disputePath: "Both parties agree a resolution",
        totalKobo: "10000",
        milestones: [
          {
            title: "Inspection",
            amountKobo: "10000",
            acceptanceCriteria: "Even coverage",
            dueDate: "2030-01-15",
          },
        ],
      },
    };
    const post = (body: unknown, who = client) =>
      who.post("/api/actions", { headers: { Origin: origin }, data: body });
    const created = await (
      await status(
        "Create with forged actAs is bound to actual client",
        await post(input),
        200,
      )
    ).json();
    const event = created.events.find((e: any) => e.CreatedEvent)?.CreatedEvent;
    expect(event.createArgument.client).toBe(config.profiles.client.party);
    const repeated = await (
      await status("Identical command replay", await post(input), 200)
    ).json();
    expect(repeated.updateId).toBe(created.updateId);
    checks.push({
      label: "Replay returns same actual update ID",
      updateId: created.updateId,
    });
    await status(
      "Changed command payload rejected",
      await post({
        ...input,
        terms: { ...input.terms, scope: "Changed payload" },
      }),
      409,
    );
    await status(
      "Worker cannot create client proposal",
      await post({ ...input, commandId: crypto.randomUUID() }, worker),
      403,
    );
    await status(
      "Client cannot accept for worker",
      await post({
        commandId: crypto.randomUUID(),
        contractId: event.contractId,
        choice: "Accept",
        actAs: [config.profiles.contractor.party],
      }),
      403,
    );
    await status(
      "Archive is not exposed",
      await post({
        commandId: crypto.randomUUID(),
        contractId: event.contractId,
        choice: "Archive",
      }),
      403,
    );
    await status(
      "Authenticated foreign Origin denied",
      await client.post("/api/actions", {
        headers: { Origin: "https://example.com" },
        data: input,
      }),
      403,
    );
    await status(
      "Oversized JSON denied",
      await client.post("/api/actions", {
        headers: { Origin: origin },
        data: { padding: "x".repeat(70000) },
      }),
      413,
    );
    await status(
      "Fake JPEG rejected",
      await client.post("/api/evidence", {
        headers: { Origin: origin },
        multipart: {
          contractId: event.contractId,
          file: {
            name: "fake.jpg",
            mimeType: "image/jpeg",
            buffer: Buffer.from("This is not a JPEG"),
          },
        },
      }),
      400,
    );
    await status(
      "Withdraw synthetic security proposal",
      await post({
        commandId: crypto.randomUUID(),
        contractId: event.contractId,
        choice: "Withdraw",
        arguments: { reason: "Security rehearsal complete" },
      }),
      200,
    );
    await status(
      "Logout",
      await client.post("/api/logout", {
        headers: { Origin: origin },
        data: {},
      }),
      200,
    );
    await status(
      "Logged-out session rejected",
      await client.get("/api/me"),
      401,
    );
    await writeFile(
      path.join(proofDir, "api-security-results.json"),
      JSON.stringify(
        {
          status: "passed",
          environment: config.network,
          checks,
        },
        null,
        2,
      ) + "\n",
    );
  } catch (error) {
    await writeFile(
      path.join(proofDir, "api-security-results.json"),
      JSON.stringify({ status: "failed", checks }, null, 2) + "\n",
    );
    throw error;
  } finally {
    await Promise.all([
      client.dispose(),
      worker.dispose(),
      anonymous.dispose(),
    ]);
  }
});
