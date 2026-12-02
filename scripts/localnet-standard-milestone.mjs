// Synthetic, loopback-only proof of the application contract and the real registry.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { SDK } from "@canton-network/wallet-sdk";
import {
  client,
  contractor,
  provider,
  registryFor,
  validatorFor,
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
} from "./localnet-v2-runtime.mjs";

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
const path = "contracts/standard/.daml/dist/retainflow-standard-0.1.0.dar";
const base = (name) => "#retainflow:RetainFlow.Agreement:" + name;
const standard = (name) =>
  "#retainflow-standard:RetainFlow.StandardFunding:" + name;
const create = (templateId, createArguments) => ({
  CreateCommand: { templateId, createArguments },
});
function created(transaction, name) {
  const event = transaction.events
    .map((event) => event.CreatedEvent)
    .find((event) => event?.templateId.endsWith(":" + name));
  assert.ok(event, "Missing created " + name);
  return event;
}
async function act(
  profile,
  label,
  templateId,
  contractId,
  choice,
  argument,
  disclosures = [],
) {
  return submit(
    profile,
    label,
    [exercise(templateId, contractId, choice, argument)],
    disclosures,
  );
}
const timestamp = (days) =>
  new Date(Date.now() + days * 86400000).toISOString();

try {
  for (const profile of [client, contractor]) {
    const ready = await fetch(validatorFor(profile) + "/readyz", {
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(ready.status, 200);
  }
  const { adminId: admin } = await registry(
    client,
    "/registry/metadata/v1/info",
  );
  const amulet = await registry(
    client,
    "/registry/metadata/v1/instruments/Amulet",
  );
  assert.equal(amulet.paused, false);
  assert.ok(amulet.supportedApis["splice-api-token-allocation-v2"] >= 1);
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
  const dar = await readFile(path);
  const manifest = execFileSync("unzip", ["-p", path, "META-INF/MANIFEST.MF"], {
    encoding: "utf8",
  }).replace(/\r?\n /g, "");
  const packageId = manifest.match(/Main-Dalf: [^\n]*-([0-9a-f]{64})\.dalf/)[1];
  for (const profile of [client, contractor]) {
    const participant = await SDK.create({
      auth,
      ledgerClientUrl: profile.ledgerUrl,
    });
    await participant.ledger.dar.upload(dar, packageId);
    proof[profile === client ? "clientParticipant" : "contractorParticipant"] =
      (await ledger(profile, "/v2/parties/participant-id")).participantId;
  }
  assert.notEqual(proof.clientParticipant, proof.contractorParticipant);
  proof.packageId = packageId;
  proof.instrument = { registry: admin, instrument: amulet.id };

  // The one-use external signing key exists only in this bootstrap scope.
  async function bootstrapExecutor() {
    const keys = sdk.keys.generate();
    const { partyId } = await sdk.party.external
      .create(keys.publicKey, { partyHint: "retainflow-standard-executor" })
      .sign(keys.privateKey)
      .execute();
    const result = await sdk.ledger
      .prepare({
        partyId,
        commands: create(standard("StandardExecutor"), {
          executor: partyId,
          registry: { admin, instrument: amulet.id },
          client: client.party,
          contractor: contractor.party,
        }),
      })
      .sign(keys.privateKey)
      .execute({ partyId });
    const { updateId } = result;
    assert.ok(updateId, "Missing executor bootstrap update");
    proof.updates.push({
      action: "Sign executor capability once",
      party: partyId,
      updateId,
    });
    const { offset } = await ledger(client, "/v2/state/ledger-end");
    const rows = await ledger(client, "/v2/state/active-contracts", {
      activeAtOffset: offset,
      eventFormat: { filtersByParty: { [client.party]: {} }, verbose: true },
    });
    const capability = rows
      .map(
        (row) =>
          row.contractEntry?.JsActiveContract?.createdEvent ||
          row.contractEntry?.ActiveContract?.createdEvent,
      )
      .find(
        (event) =>
          event?.templateId.endsWith(":StandardExecutor") &&
          event.createArgument.executor === partyId,
      );
    assert.ok(capability, "Missing signed executor capability");
    return { party: partyId, capability: capability.contractId };
  }
  const executor = await bootstrapExecutor();
  proof.executor = executor.party;
  const spendable = ({ value }) =>
    value.instrumentId?.admin === admin &&
    value.instrumentId?.id === amulet.id &&
    !value.lock;
  const sufficient = (entry) =>
    spendable(entry) && Number(entry.value.amount) >= 2;
  if (!(await view(client, holding)).some(sufficient)) {
    const [tap, disclosures] = await sdk.amulet.tap(client.party, "10");
    await submit(client, "Tap LocalNet test Amulet", [tap], disclosures);
  }

  const leg = {
    transferLegId: "milestone",
    sender: account(client),
    receiver: account(contractor),
    amount: "1.0",
    instrumentId: amulet.id,
    meta,
  };
  async function approvedPlan(label) {
    const deadline = timestamp(3);
    const policy = {
      milestoneIndex: "0",
      issuer: executor.party,
      units: "1",
      fundBy: timestamp(1),
      abandonAfter: timestamp(4),
      refundWindowSeconds: "3600",
      standardToken: {
        registryAdmin: admin,
        instrumentId: amulet.id,
        settlementDeadline: deadline,
      },
    };
    const terms = {
      projectId: run + "-" + label,
      scope: "Fictional room painting at the client's property",
      materialsResponsibility: "Client supplies paint",
      laborResponsibility: "Contractor paints",
      disputePath: "Both parties may jointly resolve a dispute",
      totalKobo: "3000000",
      milestones: [
        {
          title: "Paint room",
          amountKobo: "3000000",
          acceptanceCriteria: "Two even coats",
          dueDate: timestamp(2).slice(0, 10),
        },
      ],
      testFundingPolicy: [policy],
    };
    const proposal = created(
      await submit(client, "Propose " + label, [
        create(base("Proposal"), {
          client: client.party,
          contractor: contractor.party,
          terms,
          expiresAt: timestamp(1),
        }),
      ]),
      "Proposal",
    );
    const accepted = await act(
      contractor,
      "Accept " + label,
      base("Proposal"),
      proposal.contractId,
      "Accept",
      {},
    );
    const job = created(accepted, "Agreement");
    const registration = created(accepted, "FundingRegistration").contractId;
    const settlementId = run + "-" + label;
    const offer = created(
      await act(
        client,
        "Offer standard terms",
        standard("StandardExecutor"),
        executor.capability,
        "ProposeStandardFunding",
        { agreementId: job.contractId, registration, settlementId, deadline },
      ),
      "StandardFundingOffer",
    );
    const intent = created(
      await act(
        contractor,
        "Accept standard terms",
        standard("StandardFundingOffer"),
        offer.contractId,
        "AcceptStandardFundingTerms",
        { agreementId: job.contractId },
      ),
      "StandardFundingIntent",
    );
    const settlement = {
      id: settlementId,
      executors: [executor.party],
      cid: intent.contractId,
      meta,
    };

    async function allocate(profile, source) {
      const request = {
        settlement,
        allocation: {
          admin,
          authorizer: account(profile),
          committed: true,
          nextIterationFunding: null,
          settlementDeadline: deadline,
          meta,
          transferLegSides: [
            {
              transferLegId: leg.transferLegId,
              side: source ? "SenderSide" : "ReceiverSide",
              otherside: source ? leg.receiver : leg.sender,
              amount: leg.amount,
              instrumentId: amulet.id,
              meta,
            },
          ],
        },
        requestedAt: new Date(Date.now() - 60000).toISOString(),
        actors: [profile.party],
        inputHoldingCids: source ? [source.contractId] : [],
        extraArgs: args(),
      };
      const context = await registry(
        profile,
        "/registry/allocation-instruction/v2/allocation-factory",
        { choiceArguments: request, excludeDebugFields: true },
      );
      await act(
        profile,
        "Commit " + (source ? "sender" : "receiver"),
        allocationFactory,
        context.factoryId,
        "AllocationFactory_Allocate",
        {
          ...request,
          extraArgs: args(context.choiceContext.choiceContextData),
        },
        context.choiceContext.disclosedContracts,
      );
      const matches = (await view(profile, allocation, true)).filter(
        (row) =>
          row.value.settlement.id === settlementId &&
          row.value.allocation.authorizer.owner === profile.party,
      );
      assert.equal(matches.length, 1);
      return matches[0];
    }
    const sender = await allocate(
      client,
      await observe(client, holding, sufficient),
    );
    const receiver = await allocate(contractor);
    const shown = [sender.disclosure, receiver.disclosure];
    await expectDenial(
      "Swapped allocations cannot activate",
      /exact settlement/i,
      () =>
        act(
          contractor,
          "Wrong allocation",
          standard("StandardFundingIntent"),
          intent.contractId,
          "ActivateStandardFunding",
          {
            agreementId: job.contractId,
            senderAllocation: receiver.contractId,
            receiverAllocation: sender.contractId,
          },
          shown,
        ),
    );
    const activated = await act(
      contractor,
      "Activate both guarded allocations",
      standard("StandardFundingIntent"),
      intent.contractId,
      "ActivateStandardFunding",
      {
        agreementId: job.contractId,
        senderAllocation: sender.contractId,
        receiverAllocation: receiver.contractId,
      },
      shown,
    );
    return {
      agreementId: created(activated, "Agreement").contractId,
      lock: created(activated, "StandardLockedMilestone").contractId,
      shown,
      sender,
      receiver,
      settlement,
    };
  }

  const plan = await approvedPlan("release");
  const settleArgs = {
    settlement: plan.settlement,
    transferLegs: [leg],
    allocations: [plan.sender, plan.receiver].map(({ contractId }) => ({
      allocationCid: contractId,
      extraTransferLegSides: [],
      nextIterationFunding: null,
    })),
    actors: [executor.party],
    extraArgs: args(),
  };
  const settleContext = await registry(
    client,
    "/registry/allocation/v2/settlement-factory",
    { choiceArguments: settleArgs, excludeDebugFields: true },
  );
  const disclosures = [
    ...new Map(
      [...plan.shown, ...settleContext.choiceContext.disclosedContracts].map(
        (disclosure) => [disclosure.contractId, disclosure],
      ),
    ).values(),
  ];
  const receiptRequest = {
    actor: client.party,
    agreementId: plan.agreementId,
    factory: settleContext.factoryId,
    context: args(settleContext.choiceContext.choiceContextData),
  };
  await expectDenial("Early application release", /approved work/i, () =>
    act(
      client,
      "Early release",
      standard("StandardLockedMilestone"),
      plan.lock,
      "ReleaseStandardFunding",
      receiptRequest,
      disclosures,
    ),
  );
  await expectDenial(
    "Direct settlement without the executor",
    /authoriz|allowed actors|controller|requiring/i,
    () =>
      act(
        client,
        "Direct settlement",
        settlementFactory,
        settleContext.factoryId,
        "SettlementFactory_SettleBatch",
        {
          ...settleArgs,
          actors: [client.party],
          extraArgs: receiptRequest.context,
        },
        disclosures,
      ),
  );
  await expectDenial(
    "The client user cannot submit as the executor",
    /authoriz|permission|act.as|rights/i,
    () =>
      ledger(client, "/v2/commands/submit-and-wait-for-transaction", {
        commands: {
          commandId: run + "-executor-impersonation",
          userId: client.userId,
          actAs: [executor.party],
          commands: [
            exercise(
              settlementFactory,
              settleContext.factoryId,
              "SettlementFactory_SettleBatch",
              { ...settleArgs, extraArgs: receiptRequest.context },
            ),
          ],
          disclosedContracts: disclosures,
        },
      }),
  );
  const evidence = {
    sha256: "ab".repeat(32),
    storageReference: "synthetic:p4",
    notes: "Fictional completed work",
  };
  await expectDenial(
    "Direct work cannot bypass funding capability",
    /authoriz|controller|requiring/i,
    () =>
      act(
        contractor,
        "Direct evidence",
        base("Agreement"),
        plan.agreementId,
        "SubmitWork",
        { ...evidence, milestoneIndex: "0" },
      ),
  );
  const submitted = created(
    await act(
      contractor,
      "Submit work against live allocations",
      standard("StandardLockedMilestone"),
      plan.lock,
      "SubmitStandardWork",
      { agreementId: plan.agreementId, ...evidence },
      plan.shown,
    ),
    "Agreement",
  );
  await expectDenial(
    "Contractor cannot self-approve",
    /authoriz|controller|requiring/i,
    () =>
      act(
        contractor,
        "Self approve",
        base("Agreement"),
        submitted.contractId,
        "ApproveWork",
        { milestoneIndex: "0" },
      ),
  );
  const approved = created(
    await act(
      client,
      "Client approves work",
      base("Agreement"),
      submitted.contractId,
      "ApproveWork",
      { milestoneIndex: "0" },
    ),
    "Agreement",
  );
  const paidBefore = new Set(
    (await view(contractor, holding)).map(({ contractId }) => contractId),
  );
  const released = await act(
    client,
    "Atomically settle the approved milestone",
    standard("StandardLockedMilestone"),
    plan.lock,
    "ReleaseStandardFunding",
    { ...receiptRequest, agreementId: approved.contractId },
    disclosures,
  );
  const paid = await observe(
    contractor,
    holding,
    (entry) =>
      spendable(entry) &&
      !paidBefore.has(entry.contractId) &&
      Number(entry.value.amount) === 1,
  );
  proof.release = {
    receipt: created(released, "StandardFundingReceipt").contractId,
    holding: paid.contractId,
    amount: paid.value.amount,
  };

  const refund = await approvedPlan("refund");
  const decision = created(
    await act(
      client,
      "Propose bilateral token refund",
      standard("StandardLockedMilestone"),
      refund.lock,
      "ProposeStandardRefund",
      {
        actor: client.party,
        agreementId: refund.agreementId,
        reason: "Synthetic cancellation requested",
      },
    ),
    "StandardRefundOffer",
  );
  const contexts = await Promise.all(
    [refund.sender, refund.receiver].map((entry) =>
      registry(
        contractor,
        "/registry/allocations/v2/" +
          entry.contractId +
          "/choice-contexts/cancel",
        { excludeDebugFields: true },
      ),
    ),
  );
  const cancelDisclosures = [
    ...new Map(
      [
        ...refund.shown,
        ...contexts.flatMap((context) => context.disclosedContracts),
      ].map((disclosure) => [disclosure.contractId, disclosure]),
    ).values(),
  ];
  const refundArgs = {
    agreementId: refund.agreementId,
    senderContext: args(contexts[0].choiceContextData),
    receiverContext: args(contexts[1].choiceContextData),
  };
  await expectDenial(
    "Client cannot accept own refund",
    /authoriz|controller|requiring/i,
    () =>
      act(
        client,
        "Self refund",
        standard("StandardRefundOffer"),
        decision.contractId,
        "AcceptStandardRefund",
        refundArgs,
        cancelDisclosures,
      ),
  );
  const cancelled = await act(
    contractor,
    "Contractor independently consents to cancellation",
    standard("StandardRefundOffer"),
    decision.contractId,
    "AcceptStandardRefund",
    refundArgs,
    cancelDisclosures,
  );
  const restoredIds = new Set(
    cancelled.events.flatMap((event) =>
      event.CreatedEvent?.contractId ? [event.CreatedEvent.contractId] : [],
    ),
  );
  const returned = await observe(
    client,
    holding,
    (entry) =>
      spendable(entry) &&
      restoredIds.has(entry.contractId) &&
      Number(entry.value.amount) === 1,
  );
  proof.refund = {
    receipt: created(cancelled, "StandardFundingReceipt").contractId,
    holding: returned.contractId,
    amount: returned.value.amount,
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
