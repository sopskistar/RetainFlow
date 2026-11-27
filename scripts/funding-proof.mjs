// Real local Canton transactions in NON-REDEEMABLE TEST UNITS only.
// This trusted rehearsal runner loads the local issuer key; never expose it.
import { readFile, writeFile } from "node:fs/promises";
import { createHmac, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const c = JSON.parse(await readFile(".local/demo.json", "utf8"));
const { ledgerSecret } = JSON.parse(
  await readFile(".local/sandbox-secrets.json", "utf8"),
);
const runId = randomUUID().slice(0, 8),
  records = [];
const proof = {
  environment: "Canton 3.6.3 authenticated single-participant sandbox",
  asset:
    "Non-redeemable custom RFT-TEST units; NOT money, Canton Coin or Token Standard",
  packageId: c.packageId,
  runId,
  startedAt: new Date().toISOString(),
  status: "running",
  records,
};
const destination = "docs/PROOF/test-asset-ledger.json";
const save = () =>
  writeFile(destination, JSON.stringify(proof, null, 2) + "\n");
function token(userId) {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url",
  );
  const p = Buffer.from(
    JSON.stringify({
      sub: userId,
      aud: "retainflow-local",
      exp: Math.floor(Date.now() / 1000) + 240,
    }),
  ).toString("base64url");
  return `${h}.${p}.${createHmac("sha256", ledgerSecret).update(`${h}.${p}`).digest("base64url")}`;
}
async function call(label, profile, path, request, expected = [200]) {
  const response = await fetch(c.baseUrl + path, {
    method: request === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${token(profile.userId)}`,
      "Content-Type": "application/json",
    },
    body: request === undefined ? undefined : JSON.stringify(request),
    signal: AbortSignal.timeout(90000),
  });
  const text = await response.text();
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    result = text;
  }
  records.push({
    label,
    path,
    request,
    status: response.status,
    response: result,
  });
  await save();
  assert(
    expected.includes(response.status),
    `${label}: expected ${expected}, received ${response.status}`,
  );
  console.log(`${label}: HTTP ${response.status}`);
  return result;
}
const admin = { userId: "retainflow-bootstrap" };
const client = c.profiles.client,
  worker = c.profiles.contractor;
async function allocate(role) {
  const userId = `retainflow-${role}-${runId}`;
  await call(`Create ${role} user`, admin, "/v2/users", {
    user: { id: userId },
    rights: [],
  });
  const r = await call(`Allocate ${role} party`, admin, "/v2/parties", {
    userId,
    partyIdHint: userId,
  });
  return { userId, party: r.partyDetails.party };
}
const template = (name) =>
  `${c.packageId}:RetainFlow.${name.includes("Test") ? "TestFunding" : "Agreement"}:${name}`;
async function command(label, p, cmd, expected) {
  return call(
    label,
    p,
    "/v2/commands/submit-and-wait-for-transaction",
    {
      commands: {
        commandId: randomUUID(),
        userId: p.userId,
        actAs: [p.party],
        commands: [cmd],
      },
    },
    expected,
  );
}
const create = (label, p, name, args, expected) =>
  command(
    label,
    p,
    { CreateCommand: { templateId: template(name), createArguments: args } },
    expected,
  );
const exercise = (label, p, name, id, choice, args = {}, expected) =>
  command(
    label,
    p,
    {
      ExerciseCommand: {
        templateId: template(name),
        contractId: id,
        choice,
        choiceArgument: args,
      },
    },
    expected,
  );
function created(r, name) {
  const event = r.transaction.events
    .map((e) => e.CreatedEvent)
    .find((e) => e && e.templateId === template(name));
  assert(event, `Missing created ${name}`);
  return event.contractId;
}
async function snapshot(label, p, name) {
  const end = await call(`${label} ledger end`, p, "/v2/state/ledger-end");
  const r = await call(label, p, "/v2/state/active-contracts", {
    activeAtOffset: end.offset,
    eventFormat: { filtersByParty: { [p.party]: {} }, verbose: true },
  });
  return r
    .map((e) => e.contractEntry?.JsActiveContract?.createdEvent)
    .filter((e) => e?.templateId === template(name));
}
try {
  const issuer = await allocate("test-issuer"),
    outsider = await allocate("funding-outsider");
  const terms = {
    projectId: `Synthetic funded painting ${runId}`,
    scope: "Fictional painting on client-owned property",
    materialsResponsibility: "Client supplies paint",
    laborResponsibility: "Hired painter supplies labor",
    disputePath: "Documented bilateral resolution",
    totalKobo: "100000",
    milestones: [
      {
        title: "Painting inspection",
        amountKobo: "100000",
        acceptanceCriteria: "Even coverage and clean site",
        dueDate: "2030-01-15",
      },
    ],
  };
  async function job() {
    const p = created(
      await create("Create synthetic agreement proposal", client, "Proposal", {
        client: client.party,
        contractor: worker.party,
        terms,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      }),
      "Proposal",
    );
    return created(
      await exercise(
        "Worker accepts agreement",
        worker,
        "Proposal",
        p,
        "Accept",
      ),
      "Agreement",
    );
  }
  let agreementId = await job();
  const holdingArgs = {
    issuer: issuer.party,
    owner: client.party,
    units: "100",
  };
  await create(
    "Reject client minting issuer test units",
    client,
    "TestHolding",
    holdingArgs,
    [400, 403],
  );
  const holding = created(
    await create(
      "Issuer mints 100 non-redeemable test units",
      issuer,
      "TestHolding",
      holdingArgs,
    ),
    "TestHolding",
  );
  const second = created(
    await create(
      "Issuer mints 75 test units for withdrawal test",
      issuer,
      "TestHolding",
      { ...holdingArgs, units: "75" },
    ),
    "TestHolding",
  );
  const offerArgs = {
    beneficiary: worker.party,
    agreementId,
    milestoneIndex: "0",
  };
  const secondOffer = created(
    await exercise(
      "Offer 75 test units",
      client,
      "TestHolding",
      second,
      "OfferTestFunding",
      offerArgs,
    ),
    "TestFundingOffer",
  );
  await exercise(
    "Withdraw unaccepted offer; not protected funding",
    client,
    "TestFundingOffer",
    secondOffer,
    "WithdrawTestFundingOffer",
  );
  const before = await snapshot(
    "Before funding holdings",
    issuer,
    "TestHolding",
  );
  assert.equal(
    before.reduce((n, h) => n + BigInt(h.createArgument.units), 0n),
    175n,
  );
  const offer = created(
    await exercise(
      "Offer 100 test units",
      client,
      "TestHolding",
      holding,
      "OfferTestFunding",
      offerArgs,
    ),
    "TestFundingOffer",
  );
  await exercise(
    "Reject double use of source holding",
    client,
    "TestHolding",
    holding,
    "OfferTestFunding",
    offerArgs,
    [400, 404],
  );
  await exercise(
    "Reject client accepting for worker",
    client,
    "TestFundingOffer",
    offer,
    "AcceptTestFunding",
    {},
    [400, 403],
  );
  const lock = created(
    await exercise(
      "Worker accepts protected test-unit lock",
      worker,
      "TestFundingOffer",
      offer,
      "AcceptTestFunding",
    ),
    "FundedTestMilestone",
  );
  assert.equal(
    (
      await snapshot(
        "Outsider cannot see funded lock",
        outsider,
        "FundedTestMilestone",
      )
    ).length,
    0,
  );
  const locks = await snapshot(
    "Actual accepted lock",
    client,
    "FundedTestMilestone",
  );
  assert(
    locks.some(
      (x) => x.contractId === lock && x.createArgument.units === "100",
    ),
  );
  await exercise(
    "Reject client-only refund",
    client,
    "FundedTestMilestone",
    lock,
    "RefundTestFunding",
    { reason: "Unilateral reclaim" },
    [400, 403],
  );
  await exercise(
    "Reject premature release",
    client,
    "FundedTestMilestone",
    lock,
    "ReleaseTestFunding",
    { agreementId },
    [400, 404],
  );
  await exercise(
    "Reject contractor self-release",
    worker,
    "FundedTestMilestone",
    lock,
    "ReleaseTestFunding",
    { agreementId },
    [400, 403],
  );
  await exercise(
    "Reject outsider release",
    outsider,
    "FundedTestMilestone",
    lock,
    "ReleaseTestFunding",
    { agreementId },
    [400, 403, 404],
  );
  let other = await job();
  const submitArgs = {
    milestoneIndex: "0",
    sha256: "a".repeat(64),
    storageReference: "private:synthetic-funding-proof",
    notes: "Synthetic fixture; no property photograph",
  };
  other = created(
    await exercise(
      "Submit evidence on different job with same name",
      worker,
      "Agreement",
      other,
      "SubmitWork",
      submitArgs,
    ),
    "Agreement",
  );
  other = created(
    await exercise(
      "Approve different job",
      client,
      "Agreement",
      other,
      "ApproveWork",
      { milestoneIndex: "0" },
    ),
    "Agreement",
  );
  await exercise(
    "Reject release against another job sharing project name",
    client,
    "FundedTestMilestone",
    lock,
    "ReleaseTestFunding",
    { agreementId: other },
    [400, 404],
  );
  agreementId = created(
    await exercise(
      "Worker submits funded-job evidence",
      worker,
      "Agreement",
      agreementId,
      "SubmitWork",
      submitArgs,
    ),
    "Agreement",
  );
  agreementId = created(
    await exercise(
      "Client approves funded milestone",
      client,
      "Agreement",
      agreementId,
      "ApproveWork",
      { milestoneIndex: "0" },
    ),
    "Agreement",
  );
  agreementId = created(
    await exercise(
      "Client documents dispute",
      client,
      "Agreement",
      agreementId,
      "OpenDispute",
      {
        raisedBy: client.party,
        milestoneIndex: "0",
        reason: "Synthetic inspection dispute",
      },
    ),
    "Agreement",
  );
  await exercise(
    "Reject release while disputed",
    client,
    "FundedTestMilestone",
    lock,
    "ReleaseTestFunding",
    { agreementId },
    [400, 404],
  );
  const joint = created(
    await exercise(
      "Client proposes dispute resolution",
      client,
      "Agreement",
      agreementId,
      "ProposeJointAction",
      {
        proposedBy: client.party,
        action: {
          tag: "SettleDispute",
          value: {
            index: "0",
            approved: true,
            explanation: "Synthetic joint inspection complete",
          },
        },
      },
    ),
    "JointActionProposal",
  );
  agreementId = created(
    await exercise(
      "Worker independently accepts resolution",
      worker,
      "JointActionProposal",
      joint,
      "AcceptJointAction",
    ),
    "Agreement",
  );
  const release = await exercise(
    "Atomically release 100 actual test units",
    client,
    "FundedTestMilestone",
    lock,
    "ReleaseTestFunding",
    { agreementId },
  );
  created(release, "TestReleaseReceipt");
  // The client is not a stakeholder of the recipient holding. Its create event
  // is correctly filtered; verify the holding from the issuer view below.
  const receipt = release.transaction.events
    .map((e) => e.CreatedEvent)
    .find((e) => e?.templateId === template("TestReleaseReceipt"));
  await exercise(
    "Reject duplicate release",
    client,
    "FundedTestMilestone",
    lock,
    "ReleaseTestFunding",
    { agreementId },
    [400, 404],
  );
  const after = await snapshot(
    "Recipient holdings after actual release",
    issuer,
    "TestHolding",
  );
  assert(
    after.some(
      (h) =>
        h.contractId === receipt.createArgument.recipientHolding &&
        h.createArgument.owner === worker.party,
    ),
  );
  const balance = (party) =>
    after
      .filter((h) => h.createArgument.owner === party)
      .reduce((n, h) => n + BigInt(h.createArgument.units), 0n);
  assert.equal(balance(client.party), 75n);
  assert.equal(balance(worker.party), 100n);
  assert.equal(
    (
      await snapshot(
        "Lock consumed after release",
        client,
        "FundedTestMilestone",
      )
    ).some((x) => x.contractId === lock),
    false,
  );
  proof.balances = {
    issuedTestUnits: "175",
    clientAfter: "75",
    contractorAfter: "100",
    releasedTestUnits: "100",
    ngnTransferred: "0",
    redeemableValue: "none",
  };
  proof.committedTransactions = records.filter(
    (x) => x.response?.transaction?.updateId,
  ).length;
  proof.expectedRejections = records.filter((x) => x.status >= 400).length;
  proof.status = "passed";
  proof.completedAt = new Date().toISOString();
  await save();
  console.log(
    `PASS: ${proof.committedTransactions} real transactions, ${proof.expectedRejections} rejected commands. 100 non-redeemable TEST units released; no money moved.`,
  );
} catch (error) {
  proof.status = "failed";
  proof.error = error.message;
  await save();
  throw error;
}
