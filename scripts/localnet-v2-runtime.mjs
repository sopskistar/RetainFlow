// Shared LocalNet-only registry and JSON Ledger API helpers.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";

const config = JSON.parse(
  await readFile(
    path.join(process.env.RETAINFLOW_LOCAL_DIR || ".local", "demo.json"),
    "utf8",
  ),
);
const { client, contractor } = config.profiles;
assert.equal(config.networkKind, "LocalNet");
assert.equal(client.ledgerUrl, "http://127.0.0.1:23975");
assert.equal(contractor.ledgerUrl, "http://127.0.0.1:22975");
assert.notEqual(client.party, contractor.party);
const provider = "http://127.0.0.1:23903/api/validator";
const user = "http://127.0.0.1:22903/api/validator";
const validatorFor = (profile) => (profile === client ? provider : user);
const registryFor = (profile) => validatorFor(profile) + "/v0/scan-proxy";
const audience = "https://canton.network.global";
const encode = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const run = "retainflow-v2-" + randomUUID();
const proof = {
  environment: "Docker LocalNet test Amulet",
  run,
  updates: [],
  rejections: [],
};

async function api(base, route, userId, body) {
  const jwt =
    encode({ alg: "HS256" }) +
    "." +
    encode({
      sub: userId,
      aud: audience,
      exp: Math.floor(Date.now() / 1000) + 120,
    });
  const token =
    jwt + "." + createHmac("sha256", "unsafe").update(jwt).digest("base64url");
  const response = await fetch(base + route, {
    redirect: "error",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw Object.assign(
      new Error(route + " HTTP " + response.status + " " + (data?.code || "")),
      {
        status: response.status,
        ledgerCode: data?.code,
        ledgerCause: data?.cause,
      },
    );
  return data;
}
const ledger = (profile, route, body) =>
  api(profile.ledgerUrl, route, profile.userId, body);
const registry = (profile, route, body) =>
  api(registryFor(profile), route, profile.userId, body);
const meta = { values: {} };
const holding =
  "#splice-api-token-holding-v2:Splice.Api.Token.HoldingV2:Holding";
const allocation =
  "#splice-api-token-allocation-v2:Splice.Api.Token.AllocationV2:Allocation";
const allocationFactory =
  "#splice-api-token-allocation-instruction-v2:Splice.Api.Token.AllocationInstructionV2:AllocationFactory";
const settlementFactory =
  "#splice-api-token-allocation-v2:Splice.Api.Token.AllocationV2:SettlementFactory";
const args = (context) => ({
  context: { values: context?.values ?? {} },
  meta,
});
const account = (profile) => ({ owner: profile.party, provider: null, id: "" });

async function submit(profile, action, commands, disclosedContracts = []) {
  const { transaction } = await ledger(
    profile,
    "/v2/commands/submit-and-wait-for-transaction",
    {
      commands: {
        commandId: run + "-" + randomUUID(),
        userId: profile.userId,
        actAs: [profile.party],
        commands,
        disclosedContracts: disclosedContracts.map(
          ({ templateId, contractId, createdEventBlob, synchronizerId }) => ({
            templateId,
            contractId,
            createdEventBlob,
            synchronizerId,
          }),
        ),
      },
    },
  );
  assert.ok(transaction.updateId);
  proof.updates.push({
    action,
    party: profile.party,
    updateId: transaction.updateId,
    offset: transaction.offset,
  });
  return transaction;
}
const exercise = (templateId, contractId, choice, choiceArgument) => ({
  ExerciseCommand: { templateId, contractId, choice, choiceArgument },
});

async function view(profile, interfaceId, disclose = false) {
  const { offset } = await ledger(profile, "/v2/state/ledger-end");
  const rows = await ledger(profile, "/v2/state/active-contracts", {
    activeAtOffset: offset,
    eventFormat: {
      filtersByParty: {
        [profile.party]: {
          cumulative: [
            {
              identifierFilter: {
                InterfaceFilter: {
                  value: {
                    interfaceId,
                    includeInterfaceView: true,
                    includeCreatedEventBlob: disclose,
                  },
                },
              },
            },
          ],
        },
      },
      verbose: true,
    },
  });
  return rows.flatMap((row) => {
    const event =
      row.contractEntry?.JsActiveContract?.createdEvent ||
      row.contractEntry?.ActiveContract?.createdEvent;
    return (event?.interfaceViews || [])
      .filter((entry) => entry.viewValue)
      .map((entry) => ({
        contractId: event.contractId,
        value: entry.viewValue,
        ...(disclose
          ? {
              disclosure: {
                contractId: event.contractId,
                templateId: event.templateId,
                createdEventBlob: event.createdEventBlob,
                synchronizerId:
                  row.contractEntry?.JsActiveContract?.synchronizerId ||
                  row.contractEntry?.ActiveContract?.synchronizerId,
              },
            }
          : {}),
      }));
  });
}
async function observe(profile, interfaceId, predicate) {
  for (let tries = 0; tries < 16; tries++) {
    const result = (await view(profile, interfaceId)).find(predicate);
    if (result) return result;
    await delay(1000);
  }
  throw new Error(
    "Expected active interface view is still missing for " + profile.userId,
  );
}
async function expectDenial(action, reason, submitChoice) {
  try {
    await submitChoice();
  } catch (error) {
    assert.ok(
      error.ledgerCode && /^(400|403|409)$/.test(String(error.status)),
      action + " did not reach ledger interpretation",
    );
    assert.match(error.ledgerCause || "", reason);
    proof.rejections.push({
      action,
      code: error.ledgerCode,
      cause: error.ledgerCause,
    });
    return;
  }
  throw new Error(action + " unexpectedly committed");
}

export {
  client,
  contractor,
  provider,
  validatorFor,
  registryFor,
  audience,
  run,
  proof,
  ledger,
  registry,
  meta,
  holding,
  allocation,
  allocationFactory,
  settlementFactory,
  args,
  account,
  submit,
  exercise,
  view,
  observe,
  expectDenial,
};
