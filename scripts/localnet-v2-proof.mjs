// Isolated CIP-0112 compatibility run. This never selects a remote registry.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import { SDK } from "@canton-network/wallet-sdk";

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

async function view(profile, interfaceId) {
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
                    includeCreatedEventBlob: false,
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

try {
  await Promise.all(
    [client, contractor].map(async (p) => {
      const ready = await fetch(validatorFor(p) + "/readyz", {
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
      assert.equal(ready.status, 200);
    }),
  );
  const info = await registry(client, "/registry/metadata/v1/info");
  const { adminId: admin } = info;
  const amulet = await registry(
    client,
    "/registry/metadata/v1/instruments/Amulet",
  );
  for (const capability of [
    "allocation-v2",
    "allocation-instruction-v2",
    "holding-v2",
  ])
    assert.ok(amulet.supportedApis["splice-api-token-" + capability] >= 1);
  assert.equal(amulet.paused, false);
  proof.instrument = { id: amulet.id, admin };
  const auth = {
    method: "self_signed",
    issuer: "unsafe-auth",
    credentials: {
      clientId: "ledger-api-user",
      clientSecret: "unsafe",
      audience,
      scope: "",
    },
  };
  const sdk = await SDK.create({
    auth,
    ledgerClientUrl: client.ledgerUrl,
    amulet: {
      auth,
      validatorUrl: provider,
      registryUrl: registryFor(client),
      scanApiUrl: "http://127.0.0.1:24000/api/scan",
    },
  });
  const instrument = (entry) =>
    entry.value.instrumentId?.id === amulet.id &&
    entry.value.instrumentId?.admin === admin;
  const spendable = (entry) => instrument(entry) && !entry.value.lock;
  const sufficient = (entry) =>
    spendable(entry) && Number(entry.value.amount) >= 2;
  if (!(await view(client, holding)).some(sufficient)) {
    const [tap, disclosed] = await sdk.amulet.tap(client.party, "10");
    await submit(client, "LocalNet faucet tap", [tap], disclosed);
  }
  const receiverBefore = new Set(
    (await view(contractor, holding))
      .filter(instrument)
      .map((entry) => entry.contractId),
  );
  const leg = {
    transferLegId: "painting-handoff",
    sender: account(client),
    receiver: account(contractor),
    amount: "1.0",
    instrumentId: amulet.id,
    meta,
  };

  function settlement(suffix) {
    return {
      id: run + "-" + suffix,
      executors: [client.party],
      cid: null,
      meta,
    };
  }
  async function allocate(profile, intent, source) {
    const request = {
      settlement: intent,
      allocation: {
        admin,
        authorizer: account(profile),
        committed: true,
        transferLegSides: [
          {
            transferLegId: leg.transferLegId,
            side: source ? "SenderSide" : "ReceiverSide",
            otherside: source ? leg.receiver : leg.sender,
            instrumentId: leg.instrumentId,
            amount: leg.amount,
            meta,
          },
        ],
        nextIterationFunding: null,
        settlementDeadline: new Date(Date.now() + 600000).toISOString(),
        meta,
      },
      requestedAt: new Date(Date.now() - 60000).toISOString(),
      inputHoldingCids: source ? [source.contractId] : [],
      actors: [profile.party],
      extraArgs: args(),
    };
    const { factoryId, choiceContext } = await registry(
      profile,
      "/registry/allocation-instruction/v2/allocation-factory",
      { choiceArguments: request, excludeDebugFields: true },
    );
    await submit(
      profile,
      "Commit " + request.allocation.transferLegSides[0].side,
      [
        exercise(allocationFactory, factoryId, "AllocationFactory_Allocate", {
          ...request,
          extraArgs: args(choiceContext.choiceContextData),
        }),
      ],
      choiceContext.disclosedContracts,
    );
    return observe(
      profile,
      allocation,
      (entry) =>
        entry.value.settlement.id === intent.id &&
        entry.value.allocation.authorizer.owner === profile.party &&
        entry.value.allocation.committed === true,
    );
  }
  async function change(profile, cid, action) {
    const context = await registry(
      profile,
      "/registry/allocations/v2/" + cid + "/choice-contexts/" + action,
      { excludeDebugFields: true },
    );
    const choice =
      action === "withdraw" ? "Allocation_Withdraw" : "Allocation_Cancel";
    return submit(
      profile,
      choice,
      [
        exercise(allocation, cid, choice, {
          actors: [profile.party],
          extraArgs: args(context.choiceContextData),
        }),
      ],
      context.disclosedContracts,
    );
  }

  const original = await observe(client, holding, sufficient);
  const intent = settlement("settle");
  const sender = await allocate(client, intent, original);
  await expectDenial(
    "Sender cannot withdraw a committed allocation early",
    /committ|deadline|withdraw/i,
    () => change(client, sender.contractId, "withdraw"),
  );
  const receiver = await allocate(contractor, intent);
  await expectDenial(
    "A receiver outside the executor set cannot cancel",
    /allowed actors|executors?|authoriz|controller/i,
    () => change(contractor, receiver.contractId, "cancel"),
  );
  await observe(
    client,
    allocation,
    (entry) => entry.contractId === receiver.contractId,
  );
  const settle = {
    settlement: intent,
    transferLegs: [leg],
    allocations: [sender, receiver].map(({ contractId }) => ({
      allocationCid: contractId,
      extraTransferLegSides: [],
      nextIterationFunding: null,
    })),
    actors: [client.party],
    extraArgs: args(),
  };
  const { factoryId, choiceContext } = await registry(
    client,
    "/registry/allocation/v2/settlement-factory",
    { choiceArguments: settle, excludeDebugFields: true },
  );
  await submit(
    client,
    "Settle both independently authorized allocations",
    [
      exercise(settlementFactory, factoryId, "SettlementFactory_SettleBatch", {
        ...settle,
        extraArgs: args(choiceContext.choiceContextData),
      }),
    ],
    choiceContext.disclosedContracts,
  );
  const paid = await observe(
    contractor,
    holding,
    (entry) =>
      spendable(entry) &&
      !receiverBefore.has(entry.contractId) &&
      Number(entry.value.amount) === 1,
  );
  proof.settlement = {
    senderAllocation: sender.contractId,
    receiverAllocation: receiver.contractId,
    recipientHolding: paid.contractId,
    recipientAmount: paid.value.amount,
    senderInputConsumed: !(await view(client, holding)).some(
      (entry) => entry.contractId === original.contractId,
    ),
  };
  assert.ok(proof.settlement.senderInputConsumed);

  const cancellationSource = await observe(client, holding, sufficient);
  const cancellation = await allocate(
    client,
    settlement("cancel"),
    cancellationSource,
  );
  const locked = await observe(
    client,
    holding,
    (entry) =>
      cancellation.value.holdingCids.includes(entry.contractId) &&
      !!entry.value.lock,
  );
  const cancelled = await change(client, cancellation.contractId, "cancel");
  assert.ok(
    !(await view(client, allocation)).some(
      (entry) => entry.contractId === cancellation.contractId,
    ),
  );
  const created = new Set(
    cancelled.events.flatMap((event) =>
      event.CreatedEvent?.contractId ? [event.CreatedEvent.contractId] : [],
    ),
  );
  const restored = await observe(
    client,
    holding,
    (entry) =>
      spendable(entry) &&
      created.has(entry.contractId) &&
      Number(entry.value.amount) === Number(locked.value.amount),
  );
  proof.cancellation = {
    allocation: cancellation.contractId,
    restoredHolding: restored.contractId,
    restoredAmount: restored.value.amount,
    lockedHolding: locked.contractId,
    lockedAmount: locked.value.amount,
  };
  proof.status = "passed";
} catch (error) {
  proof.status = "blocked";
  proof.failure = {
    message: error.message,
    code: error.ledgerCode,
    cause: error.ledgerCause,
  };
  process.exitCode = 1;
}
console.log(JSON.stringify(proof, null, 2));
