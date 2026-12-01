"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Contract, Role } from "@/lib/types";
type Pending = {
  commandId: string;
  operation: string;
  contractId: string;
  milestoneIndex?: number;
  reason?: string;
  origin?: string;
};
const time = (value: string) =>
  new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value)) + " WAT";
const labels: Record<string, string> = {
  Unfunded: "Not funded",
  AwaitingFundingAcceptance: "Test units reserved; worker acceptance needed",
  TestFundsLocked: "Test units funded and locked",
  RefundAwaitingDecision: "Refund needs the other party’s decision",
  TestTokensReleased: "Test-token settlement confirmed",
  TestFundsRefunded: "Test units refunded to client",
  AbandonedTestFundsRecovered:
    "Unused test units recovered under agreed policy",
  UnfundedExpired: "Unfunded milestone cancelled",
};
export default function FundingPanel({
  job,
  role,
  party,
  index,
  refreshCount,
  onCommitted,
  onBusy,
}: {
  job: Contract;
  role: Role;
  party: string;
  index: number;
  refreshCount: number;
  onCommitted: (result: any, origin?: string, index?: number) => Promise<void>;
  onBusy: (busy: boolean) => void;
}) {
  const [snapshot, setSnapshot] = useState<any>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [reason, setReason] = useState(""),
    [pending, setPending] = useState<Pending | null>(null),
    [lastUpdate, setLastUpdate] = useState("");
  const a: any = job.createArgument.prior || job.createArgument,
    origin = a.origin;
  const key = "retainflow-pending-funding:" + party;
  const requestSequence = useRef(0);
  const refresh = useCallback(async () => {
    const sequence = ++requestSequence.current;
    try {
      const r = await fetch("/api/funding", { cache: "no-store" });
      const x = await r.json();
      if (sequence !== requestSequence.current) return;
      if (!r.ok) throw new Error(x.error);
      setSnapshot(x);
      setError("");
    } catch (e) {
      if (sequence !== requestSequence.current) return;
      setSnapshot(null);
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh, job.contractId, index, refreshCount]);
  useEffect(() => {
    try {
      const p = localStorage.getItem(key);
      setPending(p ? JSON.parse(p) : null);
    } catch {
      setError(
        "The saved request could not be read. Verify the job before creating another payment request.",
      );
    }
  }, [key]);
  const row = snapshot?.rows.find(
      (r: any) => r.origin === origin && Number(r.milestoneIndex) === index,
    ),
    stage = a.progress?.[index]?.stage;
  const entry = a.fundingEntries?.find(
    (e: any) => Number(e.policy.milestoneIndex) === index,
  );
  async function send(request: Pending) {
    setBusy(true);
    onBusy(true);
    setError("");
    setPending(request);
    try {
      localStorage.setItem(key, JSON.stringify(request));
      const r = await fetch("/api/funding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
          signal: AbortSignal.timeout(60000),
        }),
        x = await r.json();
      if (!r.ok) {
        const uncertain =
          r.status >= 500 ||
          ["OUTCOME_UNKNOWN", "OPERATION_IN_PROGRESS"].includes(x.code);
        if (!uncertain) {
          localStorage.removeItem(key);
          setPending(null);
        }
        throw new Error(
          x.error +
            (uncertain ? " Keep this request ID and check it again." : ""),
        );
      }
      await onCommitted(x, request.origin || origin, request.milestoneIndex);
      setLastUpdate(x.updateId);
      setReason("");
      localStorage.removeItem(key);
      setPending(null);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  function act(operation: string, contractId: string) {
    void send({
      operation,
      contractId,
      commandId: crypto.randomUUID(),
      milestoneIndex: index,
      origin,
      reason: reason.trim(),
    });
  }
  const disabled = busy || !!pending || row?.workFrozen;
  function exportProof() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            asset: snapshot.asset,
            environment: snapshot.environment,
            verifiedAt: snapshot.verifiedAt,
            availableUnits: snapshot.availableUnits,
            milestone: row,
            lastActionUpdateId: lastUpdate || null,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = "retainflow-test-funding-evidence.json";
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <section
      className="funding-panel"
      aria-label="Milestone payment protection"
      aria-busy={busy}
    >
      <div className="section-heading">
        <h3>Milestone payment protection</h3>
        <button onClick={() => void refresh()} disabled={busy}>
          Verify funding
        </button>
      </div>
      <p className="small subtle">
        Test units have no monetary value. They are not naira, Canton Coin or a
        bank deposit. External real-money confirmation is not connected.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {pending && (
        <div className="pending-funding" role="status">
          <strong>Existing request needs verification</strong>
          <p>
            Check this request before starting another payment action.
            Restarting the app does not create a second payment.
          </p>
          <button onClick={() => void send(pending)} disabled={busy}>
            Check existing funding request
          </button>
          <details>
            <summary>Request reference</summary>
            <p className="identifier">{pending.commandId}</p>
          </details>
        </div>
      )}
      {!snapshot ? (
        <p role="status">
          Funding is not verified. No secured balance is claimed.
        </p>
      ) : (
        <>
          <div className="funding-balance">
            <span>Your available test units</span>
            <strong>
              {new Intl.NumberFormat("en-NG").format(
                BigInt(snapshot.availableUnits),
              )}
            </strong>
          </div>
          {!entry ? (
            <p>
              This agreement has no accepted test-funding plan. Payment promises
              and external payment reports remain unfunded.
            </p>
          ) : !row ? (
            <p>Funding records have not reconciled. Refresh before acting.</p>
          ) : (
            <>
              <p className="funding-state">
                <strong>{labels[row.state] || "Funding not verified"}</strong>
                <span>{row.policy.units} test units for this milestone</span>
              </p>
              <p className="small subtle">
                Fund by {time(row.policy.fundBy)}. Unstarted work may be
                cancelled and returned to the client after{" "}
                {time(row.policy.abandonAfter)}. Submitted or disputed work has
                no automatic client refund.
              </p>
              {row.workFrozen && (
                <p>
                  A joint agreement decision is pending. Complete it before
                  changing funding.
                </p>
              )}
              <div className="funding-actions">
                {row.state === "Unfunded" &&
                  (Date.now() >= Date.parse(row.policy.fundBy) ? (
                    <button
                      disabled={disabled}
                      onClick={() => act("cancelUnfunded", job.contractId)}
                    >
                      Cancel expired unfunded milestone
                    </button>
                  ) : role === "client" ? (
                    <button
                      className="primary"
                      disabled={disabled}
                      onClick={() => act("offerFunding", job.contractId)}
                    >
                      Reserve {row.policy.units} test units
                    </button>
                  ) : (
                    <p>
                      The client must reserve the agreed test units before you
                      begin this work.
                    </p>
                  ))}
                {row.state === "AwaitingFundingAcceptance" &&
                  (role === "contractor" ? (
                    <>
                      <p>
                        Confirm the actual reserved test units to activate
                        protection. The client can withdraw this offer until you
                        accept.
                      </p>
                      <button
                        className="primary"
                        disabled={disabled}
                        onClick={() =>
                          act("acceptFunding", row.offer.contractId)
                        }
                      >
                        Accept test funding
                      </button>
                    </>
                  ) : (
                    <>
                      <p>
                        The worker must accept this reservation before it is
                        protected.
                      </p>
                      <button
                        disabled={disabled}
                        onClick={() =>
                          act("withdrawFunding", row.offer.contractId)
                        }
                      >
                        Withdraw unaccepted reservation
                      </button>
                    </>
                  ))}
                {row.state === "TestFundsLocked" && (
                  <>
                    {stage === "PaymentDue" ? (
                      <>
                        <p>
                          The client approved this work. Either original
                          participant can now release the exact funded test
                          amount to the contractor.
                        </p>
                        <button
                          className="primary"
                          disabled={disabled}
                          onClick={() =>
                            act("releaseFunding", row.lock.contractId)
                          }
                        >
                          Release {row.policy.units} test units to contractor
                        </button>
                      </>
                    ) : (
                      <p>
                        {stage === "Disputed"
                          ? "The recorded dispute blocks settlement and cancellation."
                          : "Test units stay locked until the client approves this milestone."}
                      </p>
                    )}
                    {stage !== "Disputed" && (
                      <>
                        <label>
                          Refund request reason
                          <textarea
                            aria-label="Refund request reason"
                            maxLength={2000}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                          />
                        </label>
                        <p className="small">
                          A refund returns all {row.policy.units} test units to
                          the client and cancels this milestone. The other
                          participant must explicitly accept.
                        </p>
                        <button
                          disabled={disabled || !reason.trim()}
                          onClick={() =>
                            act("requestRefund", row.lock.contractId)
                          }
                        >
                          Request joint refund
                        </button>
                      </>
                    )}
                    {stage === "Ready" &&
                      Date.now() >= Date.parse(row.policy.abandonAfter) && (
                        <button
                          disabled={disabled}
                          onClick={() =>
                            act("recoverAbandoned", row.lock.contractId)
                          }
                        >
                          Recover agreed unused test funding
                        </button>
                      )}
                  </>
                )}
                {row.state === "RefundAwaitingDecision" && (
                  <>
                    <p>
                      <strong>Requested refund:</strong>{" "}
                      {row.refund.createArgument.reason}
                    </p>
                    <p>
                      Only the client will receive the refunded{" "}
                      {row.policy.units} test units. Acceptance also cancels
                      this milestone.
                    </p>
                    {row.refund.createArgument.proposedBy === party ? (
                      <>
                        <p>
                          The other participant must decide. You cannot accept
                          your own refund.
                        </p>
                        <button
                          disabled={disabled}
                          onClick={() =>
                            act("withdrawRefund", row.refund.contractId)
                          }
                        >
                          Withdraw refund request
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          className="primary"
                          disabled={disabled || stage === "Disputed"}
                          onClick={() =>
                            act("acceptRefund", row.refund.contractId)
                          }
                        >
                          Accept joint refund
                        </button>
                        <label>
                          Reason to reject refund
                          <textarea
                            aria-label="Reason to reject refund"
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            maxLength={2000}
                          />
                        </label>
                        <button
                          disabled={disabled || !reason.trim()}
                          onClick={() =>
                            act("rejectRefund", row.refund.contractId)
                          }
                        >
                          Reject refund; keep test units locked
                        </button>
                      </>
                    )}
                    {Date.now() >=
                      Date.parse(row.refund.createArgument.proposedAt) +
                        Number(row.policy.refundWindowSeconds) * 1000 && (
                      <button
                        disabled={disabled}
                        onClick={() =>
                          act("restoreExpiredRefund", row.refund.contractId)
                        }
                      >
                        Restore locked balance after request expiry
                      </button>
                    )}
                  </>
                )}
                {row.receipt && (
                  <>
                    <p>
                      Confirmed on the ledger: {row.policy.units} test units{" "}
                      {row.state === "TestTokensReleased"
                        ? "received by the contractor"
                        : "returned to the client"}
                      . The NGN obligation remains a separate record.
                    </p>
                    <details>
                      <summary>Settlement evidence</summary>
                      <dl className="details">
                        <dt>Receipt</dt>
                        <dd className="identifier">{row.receipt.contractId}</dd>
                        <dt>Recipient holding</dt>
                        <dd className="identifier">
                          {row.receipt.createArgument.holding}
                        </dd>
                        <dt>Completed</dt>
                        <dd>{time(row.receipt.createArgument.completedAt)}</dd>
                      </dl>
                    </details>
                    <button onClick={exportProof}>
                      Export funding evidence
                    </button>
                  </>
                )}
              </div>
            </>
          )}
          <p className="small subtle">
            Verified from the ledger {time(snapshot.verifiedAt)}. Asset support:
            custom Daml test units; token-standard interoperability is not
            claimed.
          </p>
          {lastUpdate && (
            <details>
              <summary>Last funding transaction</summary>
              <p className="identifier">{lastUpdate}</p>
            </details>
          )}
        </>
      )}
    </section>
  );
}
export function FundingTerms({ terms }: { terms: any }) {
  if (!terms?.testFundingPolicy?.length) return null;
  return (
    <div className="funding-policy">
      <h4>Agreed test-funding policy</h4>
      <p>
        These units are non-redeemable test assets. They do not pay the NGN
        price.
      </p>
      <ul>
        {terms.testFundingPolicy.map((p: any) => (
          <li key={p.milestoneIndex}>
            <strong>
              {terms.milestones[Number(p.milestoneIndex)]?.title}: {p.units}{" "}
              test units.
            </strong>{" "}
            Fund by {time(p.fundBy)}. If work has not started, return unused
            test units after {time(p.abandonAfter)}. A refund request expires
            after {Number(p.refundWindowSeconds) / 3600} hours and restores the
            locked balance, without a transfer.
          </li>
        ))}
      </ul>
      <p>
        Only client-approved work can settle. Disputes block release and
        cancellation; either original participant may claim an approved test
        payment. No administrator may redirect funds.
      </p>
    </div>
  );
}
