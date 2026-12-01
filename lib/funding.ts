import { AppError, contracts, durableAction, identity } from "./server";
import type { Contract } from "./types";
const kind = (c: Contract) => c.templateId.split(":").at(-1);
const data = (c: Contract): any => c.createArgument;
const family = "RetainFlow.TestFunding";
function linked(row: Contract, registration: string) {
  const p = data(row);
  return (p.registration || p.prior?.registration) === registration;
}
function currentJob(all: Contract[], origin: string) {
  const job = all.find(
    (c) => kind(c) === "Agreement" && data(c).origin === origin,
  );
  if (!job)
    throw new AppError(
      409,
      "Finish the pending agreement decision or refresh this job first.",
    );
  return job;
}
export async function fundingSnapshot() {
  const { profile: p, c } = await identity();
  const all = await contracts(c, p);
  const issuer = c.testIssuerParty;
  const holdings = all.filter(
    (x) =>
      kind(x) === "TestHolding" &&
      data(x).issuer === issuer &&
      data(x).owner === p.party,
  );
  const jobs = all.filter((x) =>
    ["Agreement", "ClosedJob", "JointActionProposal"].includes(kind(x) || ""),
  );
  const rows: any[] = [];
  for (const job of jobs) {
    const a: any = data(job).prior || data(job);
    for (const e of a.fundingEntries || []) {
      if (e.policy.issuer !== issuer)
        throw new AppError(
          409,
          "This job uses an unrecognized test-asset issuer. Funding is not verified.",
        );
      const financial = all.filter(
        (x) =>
          x.templateId.includes(":" + family + ":") &&
          linked(x, e.registration),
      );
      const offers = financial.filter(
          (x) => kind(x) === "ProtectedFundingOffer",
        ),
        locks = financial.filter((x) => kind(x) === "ProtectedTestMilestone"),
        refunds = financial.filter(
          (x) => kind(x) === "ProtectedRefundDecision",
        ),
        receipts = financial.filter((x) => kind(x) === "ProtectedTestReceipt");
      if (
        offers.length + locks.length + refunds.length > 1 ||
        receipts.length > 1
      )
        throw new AppError(
          409,
          "Conflicting funding records require reconciliation; no protected balance is claimed.",
        );
      const receipt = receipts[0],
        completion = all.find(
          (x) =>
            kind(x) === "FundingCompletion" && x.contractId === e.completion,
        );
      let state = "Unfunded";
      if (e.cancelled) state = "UnfundedExpired";
      else if (e.completion) {
        if (
          !receipt ||
          !completion ||
          data(receipt).completionId !== e.completion ||
          data(receipt).issuer !== issuer ||
          data(receipt).policy.units !== e.policy.units ||
          data(receipt).recipient !==
            (data(receipt).outcome === "ReleasedTest" ? a.contractor : a.client)
        )
          throw new AppError(
            409,
            "Settlement proof is incomplete. No completed payment is claimed.",
          );
        state =
          data(receipt).outcome === "ReleasedTest"
            ? "TestTokensReleased"
            : data(receipt).outcome === "ExpiredTest"
              ? "AbandonedTestFundsRecovered"
              : "TestFundsRefunded";
      } else if (refunds.length) state = "RefundAwaitingDecision";
      else if (locks.length) {
        if (
          !e.activation ||
          !all.some(
            (x) =>
              kind(x) === "FundingActivation" && x.contractId === e.activation,
          )
        )
          throw new AppError(409, "Funding activation could not be verified.");
        state = "TestFundsLocked";
      } else if (offers.length) state = "AwaitingFundingAcceptance";
      else if (e.activation)
        throw new AppError(
          409,
          "The funded balance has no active lock or settlement receipt. Reconciliation is required.",
        );
      rows.push({
        origin: a.origin,
        milestoneIndex: e.policy.milestoneIndex,
        registration: e.registration,
        policy: e.policy,
        state,
        workFrozen: kind(job) !== "Agreement",
        offer: offers[0] || null,
        lock: locks[0] || null,
        refund: refunds[0] || null,
        receipt: receipt || null,
      });
    }
  }
  return {
    verifiedAt: new Date().toISOString(),
    environment: c.network,
    asset: {
      name: "RetainFlow test units",
      issuer: issuer || null,
      standard: "Custom Daml test asset; no CIP conformance demonstrated",
      redeemable: false,
    },
    availableUnits: holdings
      .reduce((n, h) => n + BigInt(data(h).units), 0n)
      .toString(),
    rows,
    externalMoney: { status: "Not integrated", confirmedRealMoney: null },
  };
}
export async function submitFunding(input: any) {
  return durableAction(input, async (p, c, role) => {
    if (!c.testIssuerParty)
      throw new AppError(503, "No supported test-asset issuer is configured.");
    const all = await contracts(c, p),
      operation = String(input.operation);
    const current = all.find((x) => x.contractId === input.contractId);
    let template: string,
      cid: string,
      choice: string,
      args: any = {};
    if (operation === "offerFunding") {
      if (role !== "client" || !current || kind(current) !== "Agreement")
        throw new AppError(
          403,
          "Only the client can fund an accepted agreement.",
        );
      const index = String(input.milestoneIndex),
        a = data(current),
        e = (a.fundingEntries || []).find(
          (e: any) => e.policy.milestoneIndex === index,
        );
      if (
        !e ||
        e.policy.issuer !== c.testIssuerParty ||
        e.activation ||
        e.completion ||
        e.cancelled ||
        all.some(
          (x) =>
            kind(x) === "ProtectedFundingOffer" && linked(x, e.registration),
        )
      )
        throw new AppError(
          409,
          "This milestone is not eligible for new funding.",
        );
      const holdings = all.filter(
        (x) =>
          kind(x) === "TestHolding" &&
          data(x).issuer === c.testIssuerParty &&
          data(x).owner === p.party,
      );
      let total = 0n;
      const selected: Contract[] = [];
      for (const h of holdings) {
        selected.push(h);
        total += BigInt(data(h).units);
        if (total >= BigInt(e.policy.units)) break;
      }
      if (total < BigInt(e.policy.units))
        throw new AppError(
          409,
          "Available test units are insufficient. No funding occurred.",
        );
      template = selected[0].templateId;
      cid = selected[0].contractId;
      choice = "OfferProtectedFunding";
      args = {
        registrationId: e.registration,
        additionalHoldings: selected.slice(1).map((h) => h.contractId),
      };
    } else if (operation === "cancelUnfunded") {
      if (!current || kind(current) !== "Agreement")
        throw new AppError(409, "Refresh this agreement first.");
      const e = (data(current).fundingEntries || []).find(
        (e: any) => e.policy.milestoneIndex === String(input.milestoneIndex),
      );
      if (!e || e.policy.issuer !== c.testIssuerParty)
        throw new AppError(403, "No supported funding plan.");
      template = current.templateId;
      cid = current.contractId;
      choice = "CancelUnfundedPlan";
      args = {
        milestoneIndex: String(input.milestoneIndex),
        cancelledBy: p.party,
      };
    } else {
      if (!current)
        throw new AppError(
          409,
          "This funding record changed. Refresh before acting.",
        );
      const d = data(current),
        locked = d.prior || d;
      if (locked.issuer !== c.testIssuerParty)
        throw new AppError(403, "Unsupported asset issuer.");
      template = current.templateId;
      cid = current.contractId;
      const expected: Record<string, [string, string]> = {
        acceptFunding: ["ProtectedFundingOffer", "AcceptProtectedFunding"],
        withdrawFunding: ["ProtectedFundingOffer", "WithdrawProtectedOffer"],
        releaseFunding: ["ProtectedTestMilestone", "ReleaseProtectedFunding"],
        requestRefund: ["ProtectedTestMilestone", "ProposeProtectedRefund"],
        recoverAbandoned: ["ProtectedTestMilestone", "RecoverAbandonedFunding"],
        acceptRefund: ["ProtectedRefundDecision", "AcceptProtectedRefund"],
        rejectRefund: ["ProtectedRefundDecision", "RejectProtectedRefund"],
        withdrawRefund: ["ProtectedRefundDecision", "WithdrawProtectedRefund"],
        restoreExpiredRefund: [
          "ProtectedRefundDecision",
          "RestoreExpiredRefund",
        ],
      };
      if (!expected[operation] || kind(current) !== expected[operation][0])
        throw new AppError(403, "This funding action is not permitted.");
      choice = expected[operation][1];
      if (
        [
          "acceptFunding",
          "releaseFunding",
          "requestRefund",
          "recoverAbandoned",
          "acceptRefund",
        ].includes(operation)
      )
        args.activeId = currentJob(all, locked.origin).contractId;
      if (operation === "releaseFunding") args.releasedBy = p.party;
      if (operation === "requestRefund") {
        args.proposedBy = p.party;
        args.reason = reason(input.reason);
      }
      if (operation === "rejectRefund") args.reason = reason(input.reason);
      if (operation === "recoverAbandoned") args.recoveredBy = p.party;
      if (operation === "restoreExpiredRefund") args.restoredBy = p.party;
      if (
        (operation === "acceptFunding" && role !== "contractor") ||
        (operation === "withdrawFunding" && role !== "client")
      )
        throw new AppError(
          403,
          "The other participant must perform this funding action.",
        );
    }
    return {
      ExerciseCommand: {
        templateId: template,
        contractId: cid,
        choice,
        choiceArgument: args,
      },
    };
  });
}
function reason(value: any) {
  if (typeof value !== "string" || !value.trim() || value.length > 2000)
    throw new AppError(
      400,
      "A clear reason of up to 2,000 characters is required.",
    );
  return value.trim();
}
