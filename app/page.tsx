"use client";
import { useEffect, useState, type FormEvent } from "react";
import type { Agreement, Contract, Role, Terms } from "@/lib/types";
import { ngn, stageLabels } from "@/lib/types";
import FundingPanel, { FundingTerms } from "./components/FundingPanel";
type Me = {
  role: Role;
  alias: string;
  party: string;
  network: string;
  testIssuerParty?: string | null;
};
type Health = {
  connected: boolean;
  version: string;
  network: string;
  checkedAt: string;
};
async function api(route: string, body?: unknown) {
  const response = await fetch("/api/" + route, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(route === "me" ? 10000 : 60000),
  });
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(
      new Error(result.error + (result.code ? ` (${result.code})` : "")),
      { code: result.code, status: response.status },
    );
  return result;
}
const kind = (c: Contract) => c.templateId.split(":").at(-1) || "";
const isJob = (c: Contract) =>
  [
    "Proposal",
    "ProposalOutcome",
    "Agreement",
    "JointActionProposal",
    "ClosedJob",
  ].includes(kind(c));
const payload = (c: Contract) =>
  c.createArgument.prior || (c.createArgument as Agreement);
const titleOf = (c: Contract) =>
  payload(c).terms?.projectId || c.createArgument.projectId || "Agreement";
const originOf = (c: Contract) =>
  payload(c).origin || c.createArgument.origin || c.contractId;
function auditSummary(action: string, reason: string) {
  if (!action.startsWith("Joint action")) return reason;
  if (reason.startsWith("ChangeTerms ("))
    return "Scope, responsibilities and milestone terms are included in this change record.";
  if (reason.startsWith("SettleDispute ("))
    return "Milestone review decision. Open the full record for the proposed outcome and reason.";
  if (reason === "FinishJob")
    return "Job closure decision. Every milestone payment report must be acknowledged before closing.";
  return reason;
}
const localTime = (value: string) =>
  new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
function money(value: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value))
    throw new Error("Enter a naira amount with up to two decimal places.");
  const [whole, fraction = ""] = value.split(".");
  return (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))).toString();
}
function example(): Terms {
  return {
    projectId: "Room repaint rehearsal",
    scope:
      "Prepare and repaint one room at the client’s own property. This is a fictional rehearsal, not a signed real-world job.",
    materialsResponsibility: "Client supplies paint, primer and filler.",
    laborResponsibility:
      "Hired painter supplies labor, tools, surface protection and cleanup.",
    disputePath:
      "Discuss the recorded issue. Either party may propose correction or approval; the other must explicitly accept. No mandatory outside reviewer.",
    totalKobo: "12000000",
    milestones: [
      [
        "Preparation",
        "3000000",
        "Fill cracks, sand surfaces and protect fittings.",
      ],
      [
        "Painting",
        "6000000",
        "Apply primer and two even coats; no visible runs.",
      ],
      [
        "Inspection",
        "3000000",
        "Complete agreed touch-ups and leave the room clean.",
      ],
    ].map(([title, amountKobo, acceptanceCriteria], i) => ({
      title,
      amountKobo,
      acceptanceCriteria,
      dueDate: new Date(Date.now() + (i + 2) * 86400000)
        .toISOString()
        .slice(0, 10),
    })),
  };
}
function Brand() {
  return (
    <a className="brand" href="/">
      <img src="/brand/mark.svg" width="32" height="32" alt="" />
      <span>RetainFlow</span>
    </a>
  );
}
function ArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <path d="m9 5 7 7-7 7" />
    </svg>
  );
}
function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="m5 12 4 4L19 6" />
    </svg>
  );
}
export default function App() {
  const [me, setMe] = useState<Me | null>(null),
    [boot, setBoot] = useState(true),
    [role, setRole] = useState<Role>("client"),
    [password, setPassword] = useState("");
  const [items, setItems] = useState<Contract[]>([]),
    [health, setHealth] = useState<Health | null>(null),
    [refreshCount, setRefreshCount] = useState(0),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [view, setView] = useState("jobs"),
    [selected, setSelected] = useState(""),
    [milestone, setMilestone] = useState(0),
    [reason, setReason] = useState(""),
    [reference, setReference] = useState(""),
    [approve, setApprove] = useState(true),
    [notes, setNotes] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [updateId, setUpdateId] = useState("");
  const [requests] = useState(() => new Map<string, string>());
  function navigation(next: string, job = selected) {
    setView(next);
    const u = new URL(location.href);
    u.searchParams.set("view", next);
    const linked = items.find((x) => x.contractId === job && isJob(x));
    if (job) u.searchParams.set("job", linked ? originOf(linked) : job);
    else u.searchParams.delete("job");
    history.replaceState({}, "", u);
  }
  function selectJob(contractId: string) {
    setSelected(contractId);
    setUpdateId("");
    setMilestone(0);
    setReason("");
    setFile(null);
    setNotes("");
    navigation(view, contractId);
  }
  async function refresh(identity = me) {
    if (!identity) return;
    setUpdateId("");
    setNotice("");
    setLoading(true);
    try {
      const [data, status] = await Promise.all([
        api("contracts"),
        api("health").catch(() => null),
      ]);
      setItems(data.contracts);
      setHealth(status);
      setRefreshCount((count) => count + 1);
      setError("");
      const requested =
        selected || new URL(location.href).searchParams.get("job") || "";
      if (
        requested &&
        !data.contracts.some(
          (x: Contract) => isJob(x) && x.contractId === requested,
        )
      ) {
        const old = items.find((x) => isJob(x) && x.contractId === requested),
          project = old ? originOf(old) : requested;
        setSelected(
          data.contracts.find(
            (x: Contract) => isJob(x) && originOf(x) === project,
          )?.contractId || "",
        );
      }
    } catch (e) {
      setError((e as Error).message);
      setHealth(null);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    const u = new URL(location.href);
    setView(u.searchParams.get("view") || "jobs");
    setSelected(u.searchParams.get("job") || "");
    api("me")
      .then((x) => {
        setMe(x);
        return refresh(x);
      })
      .catch(() => {})
      .finally(() => setBoot(false));
  }, []); // initial authenticated load
  async function signIn(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const identity = await api("login", { role, password });
      setPassword("");
      setMe(identity);
      await refresh(identity);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPassword("");
      setBusy(false);
    }
  }
  async function signOut() {
    await api("logout", {});
    setMe(null);
    setItems([]);
    setSelected("");
    setHealth(null);
    setError("");
    setNotice("");
  }
  async function action(
    choice: string,
    args: unknown = {},
    contract = items.find((x) => x.contractId === selected),
  ) {
    if (!contract) return false;
    setBusy(true);
    setError("");
    setNotice("");
    const key = contract.contractId + ":" + choice;
    if (!requests.has(key)) requests.set(key, crypto.randomUUID());
    try {
      const result = await api("actions", {
        commandId: requests.get(key),
        contractId: contract.contractId,
        choice,
        arguments: args,
      });
      setUpdateId(result.updateId);
      setNotice("Recorded on Canton. The latest agreed state is shown below.");
      const data = await api("contracts");
      setItems(data.contracts);
      const project = originOf(contract);
      setSelected(
        data.contracts.find(
          (x: Contract) => isJob(x) && originOf(x) === project,
        )?.contractId || "",
      );
      requests.delete(key);
      setReason("");
      setReference("");
      setFile(null);
      setNotes("");
      return true;
    } catch (e) {
      setError((e as Error).message);
      if ((e as Error & { code?: string }).code !== "OUTCOME_UNKNOWN")
        requests.delete(key);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function submitWork(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("contractId", selected);
      const r = await fetch("/api/evidence", { method: "POST", body: form });
      const proof = await r.json();
      if (!r.ok) throw new Error(proof.error);
      await action("SubmitWork", {
        milestoneIndex: milestone,
        notes,
        ...proof,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const current = items.find((x) => x.contractId === selected),
    a = current ? payload(current) : undefined,
    terms = a?.terms,
    progress = a?.progress?.[milestone],
    m = terms?.milestones[milestone];
  const currentKind = current ? kind(current) : "",
    joint = currentKind === "JointActionProposal";
  const active = items.filter((x) =>
    [
      "Proposal",
      "ProposalOutcome",
      "Agreement",
      "JointActionProposal",
      "ClosedJob",
    ].includes(kind(x)),
  );
  function exportAudit() {
    if (!current) return;
    const data = {
      exportedAt: new Date().toISOString(),
      environment: health?.network || me?.network,
      version: health?.version,
      contract: current,
      lastObservedUpdateId: updateId || null,
      notice:
        "Rehearsal NGN figures are fictional. Test-unit funding and NGN payment reports have separate evidence records.",
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "retainflow-audit.json";
    link.click();
    URL.revokeObjectURL(url);
  }
  if (boot)
    return (
      <>
        <header className="topbar">
          <Brand />
        </header>
        <main className="container">
          <div className="loading" role="status">
            Opening your workspace…
          </div>
        </main>
      </>
    );
  if (!me)
    return (
      <>
        <header className="topbar">
          <Brand />
          <span className="subtle">Local product rehearsal</span>
        </header>
        <main className="welcome container">
          <section>
            <h1>
              Agree the work.
              <br />
              Protect the handoff.
            </h1>
            <p className="lead">
              Shared milestones and clear evidence, from first agreement to
              payment acknowledgement.
            </p>
            <div className="story">
              <p>
                RetainFlow began with a painter completing work from his own
                pocket, then being refused payment.
              </p>
              <p>
                Our first pilot starts at the project owner’s own property, with
                a painter he hires. Both sides agree what is due and what counts
                as done.
              </p>
            </div>
            <p className="truth">
              This local rehearsal executes real Canton contracts with fictional
              job values. Funded payment protection is being developed. No money
              is held or transferred here.
            </p>
          </section>
          <section className="signin">
            <h2>Open your workspace</h2>
            <p>Use your separate rehearsal account.</p>
            <form onSubmit={signIn}>
              <label>
                Account
                <select
                  aria-label="Account"
                  value={role}
                  onChange={(e) => setRole(e.target.value as Role)}
                >
                  <option value="client">Client / project owner</option>
                  <option value="contractor">Contractor / hired painter</option>
                </select>
              </label>
              <label>
                Password
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              <button className="primary full" disabled={busy}>
                {busy ? "Signing in…" : "Sign in"}
              </button>
            </form>
            <p className="small subtle">
              Use the private rehearsal credentials provided by the project
              owner. Each participant signs in separately to record consent.
            </p>
          </section>
        </main>
      </>
    );
  return (
    <>
      <a className="skip" href="#workspace">
        Skip to workspace
      </a>
      <header className="topbar">
        <Brand />
        <nav aria-label="Main navigation">
          {[
            ["jobs", "Jobs"],
            ["audit", "Audit trail"],
            ["health", "Data health"],
            ["settings", "Identity"],
          ].map(([key, label]) => (
            <a
              key={key}
              className={view === key ? "selected" : ""}
              href={"/?view=" + key + (selected ? "&job=" + selected : "")}
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="account">
          <span>
            {me.role === "client" ? "Client workspace" : "Contractor workspace"}
          </span>
          <button className="quiet" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>
      <main
        id="workspace"
        className="container workspace"
        aria-busy={busy || loading}
      >
        <div className="workspace-head">
          <div>
            <h1>
              {view === "health"
                ? "Data health"
                : view === "settings"
                  ? "Your identity"
                  : view === "new"
                    ? "Agree a painting job"
                    : view === "amend"
                      ? "Propose a change"
                      : view === "audit"
                        ? "Private audit trail"
                        : "Your painting jobs"}
            </h1>
            <p className="subtle">
              {view === "jobs"
                ? "Clear terms. Reviewed work. An accountable handoff."
                : "Client and contractor retain their own authority."}
            </p>
          </div>
          <div className="head-actions">
            <span
              className={"connection " + (health?.connected ? "connected" : "")}
            >
              {health?.connected
                ? "Canton connected"
                : "Connection not verified"}
            </span>
            <button onClick={() => refresh()} disabled={busy || loading}>
              {loading ? "Refreshing…" : "Refresh"}
            </button>
            {me.role === "client" && view === "jobs" && (
              <button
                className="primary"
                onClick={() => {
                  setSelected("");
                  navigation("new", "");
                }}
              >
                New agreement
              </button>
            )}
          </div>
        </div>
        <div className="rehearsal-note">
          <strong>Local rehearsal</strong>
          <span>
            Use fictional values and evidence only. Verified test units have no
            monetary value. No real money moves.
          </span>
        </div>
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="success">
            {notice}
          </div>
        )}
        {(view === "new" || view === "amend") && (
          <AgreementForm
            testIssuer={me.testIssuerParty}
            initial={view === "amend" ? terms : undefined}
            busy={busy}
            onCancel={() => navigation("jobs")}
            onSave={async (t, why) => {
              if (view === "amend") {
                const recorded = await action("ProposeJointAction", {
                  kind: "amend",
                  terms: t,
                  reason: why,
                });
                if (recorded) navigation("jobs");
                return;
              }
              setBusy(true);
              try {
                const result = await api("actions", {
                  operation: "create",
                  commandId: crypto.randomUUID(),
                  terms: t,
                });
                setUpdateId(result.updateId);
                const data = await api("contracts");
                setItems(data.contracts);
                setSelected(
                  data.contracts.find(
                    (x: Contract) =>
                      x.contractId ===
                      result.events.find((event: any) => event.CreatedEvent)
                        ?.CreatedEvent.contractId,
                  )?.contractId || "",
                );
                setNotice(
                  "Proposal recorded. The hired painter must sign in and accept.",
                );
                navigation("jobs");
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
        {view === "health" && (
          <section className="sheet narrow">
            <h2>Verified from the participant</h2>
            {health ? (
              <dl className="details">
                <dt>Connection</dt>
                <dd>{health.connected ? "Ready" : "Not ready"}</dd>
                <dt>Environment</dt>
                <dd>{health.network}</dd>
                <dt>Canton version</dt>
                <dd>{health.version}</dd>
                <dt>Checked</dt>
                <dd>{localTime(health.checkedAt)} WAT</dd>
                <dt>Funding</dt>
                <dd>Test funding is verified per milestone</dd>
              </dl>
            ) : (
              <p>
                Health could not be verified. Check the configured local
                participant and token issuer, then refresh.
              </p>
            )}
            <p>
              This workspace uses a development ledger. Bank verification and
              real-money funding are unavailable.
            </p>
          </section>
        )}
        {view === "settings" && (
          <section className="sheet narrow">
            <h2>{me.alias}</h2>
            <dl className="details">
              <dt>Account role</dt>
              <dd>
                {me.role === "client"
                  ? "Client / property owner"
                  : "Contractor / hired painter"}
              </dd>
              <dt>Ledger party</dt>
              <dd className="identifier">{me.party}</dd>
              <dt>Session</dt>
              <dd>Private local rehearsal account; expires after two hours.</dd>
            </dl>
            <p>
              Your account submits only as your ledger party. The other
              participant signs in separately. No real pilot identity has been
              enrolled.
            </p>
          </section>
        )}
        {(view === "jobs" || view === "audit") && (
          <>
            {loading && items.length === 0 ? (
              <div className="loading" role="status">
                Reading your private agreements…
              </div>
            ) : error && items.length === 0 ? (
              <section className="empty">
                <h2>Reconnect to load your jobs</h2>
                <p>
                  Check the connection message above, then refresh to read your
                  private agreements.
                </p>
              </section>
            ) : active.length === 0 ? (
              <section className="empty">
                <h2>
                  {me.role === "client"
                    ? "Start with the agreement."
                    : "Your invitation will appear here."}
                </h2>
                <p>
                  {me.role === "client"
                    ? "Set the scope, milestones, materials and inspection criteria. Your hired painter then reviews and accepts."
                    : "The client must create a proposal for your party. You can review every term before accepting."}
                </p>
                {me.role === "client" && (
                  <button className="primary" onClick={() => navigation("new")}>
                    Create first proposal
                  </button>
                )}
              </section>
            ) : (
              <div className="job-layout">
                <label className="mobile-job-select">
                  Your private jobs
                  <select
                    aria-label="Your private jobs"
                    value={selected}
                    onChange={(e) => selectJob(e.target.value)}
                  >
                    <option value="">Choose a painting job</option>
                    {active.map((x) => (
                      <option key={x.contractId} value={x.contractId}>
                        {titleOf(x)}
                      </option>
                    ))}
                  </select>
                </label>
                <aside className="job-index" aria-label="Your private jobs">
                  <h2>
                    Agreements <span className="count">{active.length}</span>
                  </h2>
                  {active.map((x) => (
                    <button
                      key={x.contractId}
                      className={
                        "job-link " +
                        (x.contractId === selected ? "chosen" : "")
                      }
                      aria-pressed={x.contractId === selected}
                      onClick={() => selectJob(x.contractId)}
                    >
                      <span>
                        <strong>{titleOf(x)}</strong>
                        <small>
                          {kind(x) === "ProposalOutcome"
                            ? x.createArgument.outcome
                            : kind(x) === "Proposal"
                              ? "Awaiting worker acceptance"
                              : kind(x) === "ClosedJob"
                                ? "Closed"
                                : kind(x) === "JointActionProposal"
                                  ? "Awaiting joint decision"
                                  : "Agreed and active"}
                        </small>
                      </span>
                      <ArrowIcon />
                    </button>
                  ))}
                </aside>
                <div className="job-content">
                  {!current ? (
                    <section className="empty">
                      <h2>Choose an agreement</h2>
                      <p>Review its scope, milestones and private history.</p>
                    </section>
                  ) : (
                    <>
                      <header className="job-heading">
                        <div>
                          <h2>{titleOf(current)}</h2>
                          <p>
                            {currentKind === "ProposalOutcome"
                              ? current.createArgument.outcome
                              : currentKind === "ClosedJob"
                                ? "Job closed by both parties"
                                : currentKind === "Proposal"
                                  ? "Scope proposed; work is not active yet"
                                  : joint
                                    ? "A shared decision needs the other party’s consent"
                                    : "Bilateral agreement active"}
                          </p>
                        </div>
                        {terms && (
                          <strong className="job-total">
                            {ngn(terms.totalKobo)}
                          </strong>
                        )}
                      </header>
                      {currentKind === "ProposalOutcome" ? (
                        <section className="sheet">
                          <h3>
                            Proposal{" "}
                            {current.createArgument.outcome?.toLowerCase()}
                          </h3>
                          <p>{current.createArgument.reason}</p>
                          <p>No active work agreement was created.</p>
                        </section>
                      ) : (
                        <div className="commitment">
                          <div>
                            <CheckIcon />
                            <span>Client proposed the terms</span>
                          </div>
                          <div
                            className={
                              currentKind === "Proposal" ? "pending" : ""
                            }
                          >
                            {currentKind !== "Proposal" && <CheckIcon />}
                            <span>
                              {currentKind === "Proposal"
                                ? "Worker acceptance pending"
                                : "Worker accepted the terms"}
                            </span>
                          </div>
                        </div>
                      )}
                      {view === "audit" ? (
                        <section className="sheet">
                          <div className="section-heading">
                            <h3>Agreement history</h3>
                            <button onClick={exportAudit}>
                              Export private audit
                            </button>
                          </div>
                          <p className="small subtle">
                            Times are shown in West Africa Time (UTC+1). This is
                            a private workflow record, not verified bank
                            settlement.
                          </p>
                          <ol className="timeline">
                            {a?.history?.map((entry, index) => (
                              <li key={index}>
                                <time>{localTime(entry.recordedAt)}</time>
                                <div>
                                  <strong>{entry.action}</strong>
                                  <p>
                                    {auditSummary(entry.action, entry.reason)}
                                  </p>
                                  {auditSummary(entry.action, entry.reason) !==
                                    entry.reason && (
                                    <details>
                                      <summary>Full decision record</summary>
                                      <p>{entry.reason}</p>
                                    </details>
                                  )}
                                </div>
                              </li>
                            )) || (
                              <li>
                                {currentKind === "ProposalOutcome"
                                  ? `Proposal ${current.createArgument.outcome?.toLowerCase()}: ${current.createArgument.reason}`
                                  : "Proposal recorded; awaiting the worker’s acceptance."}
                              </li>
                            )}
                          </ol>
                          <LedgerDetails
                            current={current}
                            updateId={updateId}
                          />
                        </section>
                      ) : currentKind === "ProposalOutcome" ? (
                        <LedgerDetails current={current} updateId={updateId} />
                      ) : (
                        <>
                          {joint && (
                            <section className="decision">
                              <h3>
                                {current.createArgument.action?.tag ===
                                "FinishJob"
                                  ? "Confirm job closure"
                                  : current.createArgument.action?.tag ===
                                      "ChangeTerms"
                                    ? "Review proposed agreement changes"
                                    : "Review the proposed dispute resolution"}
                              </h3>
                              <p>
                                {current.createArgument.action?.value
                                  .explanation ||
                                  "All milestone payment reports have been mutually acknowledged. Closing preserves the private job record."}
                              </p>
                              {current.createArgument.action?.tag ===
                                "SettleDispute" && (
                                <p>
                                  Proposed outcome:{" "}
                                  {current.createArgument.action.value.approved
                                    ? "approve work and record payment due"
                                    : "request correction"}
                                  .
                                </p>
                              )}
                              {current.createArgument.action?.tag ===
                                "ChangeTerms" && (
                                <div>
                                  <p>
                                    <strong>Replacement scope:</strong>{" "}
                                    {
                                      current.createArgument.action.value
                                        .replacement?.scope
                                    }
                                  </p>
                                  <p>
                                    <strong>Total:</strong>{" "}
                                    {ngn(
                                      current.createArgument.action.value
                                        .replacement?.totalKobo || "0",
                                    )}
                                  </p>
                                  <p>
                                    <strong>Materials:</strong>{" "}
                                    {
                                      current.createArgument.action.value
                                        .replacement?.materialsResponsibility
                                    }
                                  </p>
                                  <p>
                                    <strong>Labor:</strong>{" "}
                                    {
                                      current.createArgument.action.value
                                        .replacement?.laborResponsibility
                                    }
                                  </p>
                                  <p>
                                    <strong>Dispute path:</strong>{" "}
                                    {
                                      current.createArgument.action.value
                                        .replacement?.disputePath
                                    }
                                  </p>
                                  {current.createArgument.action.value.replacement?.milestones.map(
                                    (x, i) => (
                                      <p key={i}>
                                        {x.title}: {ngn(x.amountKobo)} /{" "}
                                        {x.dueDate} / {x.acceptanceCriteria}
                                      </p>
                                    ),
                                  )}
                                </div>
                              )}
                              {current.createArgument.proposedBy ===
                              me.party ? (
                                <>
                                  <p>
                                    The other party must sign in to accept. You
                                    cannot accept your own proposal.
                                  </p>
                                  <label>
                                    Withdrawal reason
                                    <textarea
                                      aria-label="Withdrawal reason"
                                      value={reason}
                                      onChange={(e) =>
                                        setReason(e.target.value)
                                      }
                                    />
                                  </label>
                                  <button
                                    disabled={busy || !reason.trim()}
                                    onClick={() =>
                                      action("WithdrawJointAction", { reason })
                                    }
                                  >
                                    Withdraw proposal
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    className="primary"
                                    disabled={busy}
                                    onClick={() => action("AcceptJointAction")}
                                  >
                                    Accept proposed decision
                                  </button>
                                  <label>
                                    Reason to decline
                                    <textarea
                                      aria-label="Reason to decline"
                                      value={reason}
                                      onChange={(e) =>
                                        setReason(e.target.value)
                                      }
                                    />
                                  </label>
                                  <button
                                    disabled={busy || !reason.trim()}
                                    onClick={() =>
                                      action("RejectJointAction", { reason })
                                    }
                                  >
                                    Decline proposal
                                  </button>
                                </>
                              )}
                            </section>
                          )}
                          <section className="sheet terms">
                            <h3>What both sides are agreeing to</h3>
                            <p>{terms?.scope}</p>
                            <dl className="details">
                              <dt>Materials</dt>
                              <dd>{terms?.materialsResponsibility}</dd>
                              <dt>Labor</dt>
                              <dd>{terms?.laborResponsibility}</dd>
                              <dt>Dispute path</dt>
                              <dd>{terms?.disputePath}</dd>
                            </dl>
                            {currentKind === "Proposal" && (
                              <div className="decision-inline">
                                {me.role === "contractor" ? (
                                  <>
                                    <p>
                                      Accepting commits your party to all scope,
                                      milestone amounts, due dates and
                                      inspection criteria below.
                                    </p>
                                    <button
                                      className="primary"
                                      disabled={busy}
                                      onClick={() => action("Accept")}
                                    >
                                      Accept this agreement
                                    </button>
                                    <label>
                                      Reason to decline
                                      <textarea
                                        aria-label="Reason to decline"
                                        value={reason}
                                        onChange={(e) =>
                                          setReason(e.target.value)
                                        }
                                      />
                                    </label>
                                    <button
                                      disabled={busy || !reason.trim()}
                                      onClick={() =>
                                        action("Decline", { reason })
                                      }
                                    >
                                      Decline agreement
                                    </button>
                                  </>
                                ) : (
                                  <p>
                                    The worker must sign in with their own
                                    account to review and accept. Work has not
                                    been activated.
                                  </p>
                                )}
                              </div>
                            )}
                            <FundingTerms terms={terms} />
                            {currentKind === "Agreement" &&
                              !a?.fundingEntries?.length &&
                              a?.progress?.every(
                                (x) => x.stage === "Ready",
                              ) && (
                                <button
                                  onClick={() => navigation("amend")}
                                  disabled={busy}
                                >
                                  Propose changed terms
                                </button>
                              )}
                          </section>
                          <section className="milestone-workbench">
                            <div className="milestone-list">
                              <h3>Agreed milestones</h3>
                              {terms?.milestones.map((x, i) => (
                                <button
                                  key={i}
                                  aria-pressed={milestone === i}
                                  className={milestone === i ? "chosen" : ""}
                                  onClick={() => {
                                    setMilestone(i);
                                    setReason("");
                                    setFile(null);
                                    setNotes("");
                                  }}
                                >
                                  <span className="step-number">
                                    {a?.progress?.[i]?.stage ===
                                    "PaymentAcknowledged" ? (
                                      <CheckIcon />
                                    ) : (
                                      i + 1
                                    )}
                                  </span>
                                  <span>
                                    <strong>{x.title}</strong>
                                    <small>
                                      {a?.progress?.[i]
                                        ? stageLabels[a.progress[i].stage]
                                        : "Not active"}
                                    </small>
                                  </span>
                                  <span className="amount">
                                    {ngn(x.amountKobo)}
                                  </span>
                                </button>
                              ))}
                            </div>
                            <div className="review-sheet">
                              {m && (
                                <>
                                  <div className="section-heading">
                                    <h3>{m.title}</h3>
                                    <span
                                      className={
                                        "status " +
                                        (progress?.stage === "Disputed"
                                          ? "warning"
                                          : "")
                                      }
                                    >
                                      {progress
                                        ? stageLabels[progress.stage]
                                        : "Awaiting agreement"}
                                    </span>
                                  </div>
                                  <p className="criterion">
                                    {m.acceptanceCriteria}
                                  </p>
                                  <p className="small subtle">
                                    Due{" "}
                                    {new Intl.DateTimeFormat("en-NG", {
                                      dateStyle: "medium",
                                      timeZone: "UTC",
                                    }).format(
                                      new Date(m.dueDate + "T12:00:00Z"),
                                    )}
                                    . Amount {ngn(m.amountKobo)}.
                                  </p>
                                  {progress?.reviewReason && (
                                    <p className="review-reason">
                                      <strong>Review note:</strong>{" "}
                                      {progress.reviewReason}
                                    </p>
                                  )}
                                  {progress?.evidence.map((e, i) => (
                                    <div className="evidence" key={i}>
                                      <div>
                                        <strong>
                                          Evidence submission {i + 1}
                                        </strong>
                                        <time>
                                          {localTime(e.submittedAt)} WAT
                                        </time>
                                      </div>
                                      <p>{e.notes}</p>
                                      {e.storageReference.startsWith(
                                        "private:",
                                      ) && (
                                        <a
                                          href={
                                            "/api/evidence/" +
                                            e.storageReference.slice(8)
                                          }
                                        >
                                          Download private evidence
                                        </a>
                                      )}
                                      <details>
                                        <summary>Evidence integrity</summary>
                                        <p className="identifier">
                                          SHA-256: {e.sha256}
                                        </p>
                                        <p className="small">
                                          The hash checks file consistency. It
                                          does not establish that the work is
                                          complete.
                                        </p>
                                      </details>
                                    </div>
                                  ))}
                                  <FundingPanel
                                    refreshCount={refreshCount}
                                    job={current}
                                    role={me.role}
                                    party={me.party}
                                    index={milestone}
                                    onBusy={setBusy}
                                    onCommitted={async (
                                      result,
                                      target,
                                      index,
                                    ) => {
                                      const data = await api("contracts");
                                      setItems(data.contracts);
                                      const next = data.contracts.find(
                                        (x: Contract) =>
                                          isJob(x) &&
                                          originOf(x) ===
                                            (target || originOf(current)),
                                      );
                                      if (next) {
                                        setSelected(next.contractId);
                                        setMilestone(index || 0);
                                        navigation("jobs", originOf(next));
                                      }
                                      setUpdateId(result.updateId);
                                    }}
                                  />
                                  {!joint && currentKind === "Agreement" && (
                                    <div className="work-actions">
                                      {me.role === "contractor" &&
                                        (!a?.fundingEntries?.some(
                                          (e) =>
                                            Number(e.policy.milestoneIndex) ===
                                            milestone,
                                        ) ||
                                          a.fundingEntries.some(
                                            (e) =>
                                              Number(
                                                e.policy.milestoneIndex,
                                              ) === milestone &&
                                              !!e.activation &&
                                              !e.cancelled,
                                          )) &&
                                        [
                                          "Ready",
                                          "CorrectionRequested",
                                        ].includes(progress?.stage || "") && (
                                          <form onSubmit={submitWork}>
                                            <h4>Submit completed work</h4>
                                            <label>
                                              Work evidence
                                              <input
                                                key={selected + milestone}
                                                type="file"
                                                aria-label="Work evidence"
                                                accept="image/png,image/jpeg,text/plain"
                                                required
                                                onChange={(e) =>
                                                  setFile(
                                                    e.target.files?.[0] || null,
                                                  )
                                                }
                                              />
                                              <small>
                                                PNG, JPEG or text note. Up to 5
                                                MB. Use synthetic files in this
                                                rehearsal.
                                              </small>
                                            </label>
                                            <label>
                                              Completion notes
                                              <textarea
                                                aria-label="Completion notes"
                                                required
                                                maxLength={2000}
                                                value={notes}
                                                onChange={(e) =>
                                                  setNotes(e.target.value)
                                                }
                                              />
                                            </label>
                                            <button
                                              className="primary"
                                              disabled={busy || !file}
                                            >
                                              {busy
                                                ? "Recording…"
                                                : "Submit work for review"}
                                            </button>
                                          </form>
                                        )}
                                      {me.role === "client" &&
                                        progress?.stage === "Submitted" && (
                                          <>
                                            <h4>Review this work</h4>
                                            <button
                                              className="primary"
                                              disabled={busy}
                                              onClick={() =>
                                                action("ApproveWork", {
                                                  milestoneIndex: milestone,
                                                })
                                              }
                                            >
                                              Approve work
                                            </button>
                                            <label>
                                              Correction or dispute reason
                                              <textarea
                                                aria-label="Correction or dispute reason"
                                                value={reason}
                                                onChange={(e) =>
                                                  setReason(e.target.value)
                                                }
                                                maxLength={2000}
                                              />
                                            </label>
                                            <div className="button-row">
                                              <button
                                                disabled={
                                                  busy || !reason.trim()
                                                }
                                                onClick={() =>
                                                  action("RequestCorrection", {
                                                    milestoneIndex: milestone,
                                                    reason,
                                                  })
                                                }
                                              >
                                                Request correction
                                              </button>
                                              <button
                                                disabled={
                                                  busy || !reason.trim()
                                                }
                                                onClick={() =>
                                                  action("OpenDispute", {
                                                    milestoneIndex: milestone,
                                                    reason,
                                                  })
                                                }
                                              >
                                                Open dispute
                                              </button>
                                            </div>
                                          </>
                                        )}
                                      {progress?.stage === "Disputed" && (
                                        <>
                                          <h4>Resolve the recorded issue</h4>
                                          {progress.disputeResponse && (
                                            <p>
                                              <strong>Latest response:</strong>{" "}
                                              {progress.disputeResponse}
                                            </p>
                                          )}
                                          <label>
                                            Response or proposed resolution
                                            <textarea
                                              aria-label="Response or proposed resolution"
                                              maxLength={2000}
                                              value={reason}
                                              onChange={(e) =>
                                                setReason(e.target.value)
                                              }
                                            />
                                          </label>
                                          <button
                                            disabled={busy || !reason.trim()}
                                            onClick={() =>
                                              action("RespondToDispute", {
                                                milestoneIndex: milestone,
                                                reason,
                                              })
                                            }
                                          >
                                            Record response
                                          </button>
                                          <label>
                                            Proposed outcome
                                            <select
                                              value={
                                                approve ? "approve" : "correct"
                                              }
                                              onChange={(e) =>
                                                setApprove(
                                                  e.target.value === "approve",
                                                )
                                              }
                                            >
                                              <option value="approve">
                                                Approve work; payment due
                                              </option>
                                              <option value="correct">
                                                Request correction
                                              </option>
                                            </select>
                                          </label>
                                          <button
                                            className="primary"
                                            disabled={busy || !reason.trim()}
                                            onClick={() =>
                                              action("ProposeJointAction", {
                                                kind: "settle",
                                                milestoneIndex: milestone,
                                                approve,
                                                reason,
                                              })
                                            }
                                          >
                                            Propose resolution
                                          </button>
                                        </>
                                      )}
                                      {progress?.stage === "PaymentDue" && (
                                        <>
                                          <h4>
                                            {ngn(m.amountKobo)} payment due
                                          </h4>
                                          <p>
                                            Approval records an NGN obligation,
                                            not a bank transfer. Test-unit
                                            protection and settlement are
                                            verified separately above.
                                          </p>
                                          {a?.fundingEntries?.some(
                                            (e) =>
                                              Number(
                                                e.policy.milestoneIndex,
                                              ) === milestone &&
                                              !e.cancelled &&
                                              !e.completion,
                                          ) && (
                                            <p>
                                              Complete the agreed test-unit
                                              release or refund before recording
                                              an external payment report.
                                            </p>
                                          )}
                                          {me.role === "client" &&
                                            !a?.fundingEntries?.some(
                                              (e) =>
                                                Number(
                                                  e.policy.milestoneIndex,
                                                ) === milestone &&
                                                !e.cancelled &&
                                                !e.completion,
                                            ) && (
                                              <>
                                                <label>
                                                  External payment reference
                                                  <input
                                                    value={reference}
                                                    onChange={(e) =>
                                                      setReference(
                                                        e.target.value,
                                                      )
                                                    }
                                                    maxLength={200}
                                                  />
                                                </label>
                                                <button
                                                  className="primary"
                                                  disabled={
                                                    busy || !reference.trim()
                                                  }
                                                  onClick={() =>
                                                    action("ReportPayment", {
                                                      milestoneIndex: milestone,
                                                      reference,
                                                    })
                                                  }
                                                >
                                                  Record payment report
                                                </button>
                                              </>
                                            )}
                                        </>
                                      )}
                                      {progress?.stage ===
                                        "PaymentSelfReported" && (
                                        <>
                                          <h4>The client reported payment</h4>
                                          <p>
                                            Reference:{" "}
                                            {progress.paymentReference}. This
                                            report has not been verified by a
                                            bank.
                                          </p>
                                          {me.role === "contractor" && (
                                            <>
                                              <button
                                                className="primary"
                                                disabled={busy}
                                                onClick={() =>
                                                  action("AcknowledgePayment", {
                                                    milestoneIndex: milestone,
                                                  })
                                                }
                                              >
                                                Acknowledge payment
                                              </button>
                                              <label>
                                                Reason if payment was not
                                                received
                                                <textarea
                                                  aria-label="Reason if payment was not received"
                                                  value={reason}
                                                  onChange={(e) =>
                                                    setReason(e.target.value)
                                                  }
                                                />
                                              </label>
                                              <button
                                                disabled={
                                                  busy || !reason.trim()
                                                }
                                                onClick={() =>
                                                  action(
                                                    "RejectPaymentReport",
                                                    {
                                                      milestoneIndex: milestone,
                                                      reason,
                                                    },
                                                  )
                                                }
                                              >
                                                Reject payment report
                                              </button>
                                            </>
                                          )}
                                        </>
                                      )}
                                      {progress?.stage ===
                                        "PaymentAcknowledged" && (
                                        <p className="success">
                                          Both parties acknowledged this payment
                                          record. This is not independently
                                          verified bank settlement.
                                        </p>
                                      )}
                                      {[
                                        "CorrectionRequested",
                                        "PaymentDue",
                                      ].includes(progress?.stage || "") && (
                                        <details>
                                          <summary>Raise a dispute</summary>
                                          <label>
                                            Dispute reason
                                            <textarea
                                              aria-label="Dispute reason"
                                              value={reason}
                                              onChange={(e) =>
                                                setReason(e.target.value)
                                              }
                                            />
                                          </label>
                                          <button
                                            disabled={busy || !reason.trim()}
                                            onClick={() =>
                                              action("OpenDispute", {
                                                milestoneIndex: milestone,
                                                reason,
                                              })
                                            }
                                          >
                                            Record dispute
                                          </button>
                                        </details>
                                      )}
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </section>
                          {currentKind === "Agreement" &&
                            a?.progress?.every((x) =>
                              ["PaymentAcknowledged", "Cancelled"].includes(
                                x.stage,
                              ),
                            ) && (
                              <section className="close-job">
                                <h3>Ready for a shared close</h3>
                                <p>
                                  All milestone reports have been mutually
                                  acknowledged. Ask the other party to confirm
                                  closure.
                                </p>
                                <button
                                  className="primary"
                                  disabled={busy}
                                  onClick={() =>
                                    action("ProposeJointAction", {
                                      kind: "close",
                                    })
                                  }
                                >
                                  Propose job closure
                                </button>
                              </section>
                            )}
                          <footer className="job-footer">
                            <div>
                              <strong>
                                {ngn(
                                  (
                                    terms?.milestones.reduce(
                                      (sum, x, i) =>
                                        sum +
                                        ([
                                          "PaymentAcknowledged",
                                          "Cancelled",
                                        ].includes(
                                          a?.progress?.[i]?.stage || "",
                                        )
                                          ? 0n
                                          : BigInt(x.amountKobo)),
                                      0n,
                                    ) || 0n
                                  ).toString(),
                                )}
                              </strong>
                              <span>Amount not yet mutually acknowledged</span>
                            </div>
                            <button onClick={() => navigation("audit")}>
                              View private audit trail
                            </button>
                          </footer>
                          <LedgerDetails
                            current={current}
                            updateId={updateId}
                          />
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}
        <footer className="workspace-footer">
          <span>RetainFlow / agreed work, accountable payments</span>
          <span>Dates and times: Africa/Lagos (WAT)</span>
        </footer>
      </main>
    </>
  );
}
function LedgerDetails({
  current,
  updateId,
}: {
  current: Contract;
  updateId: string;
}) {
  return (
    <details className="ledger-details">
      <summary>Verify this ledger record</summary>
      <dl className="details">
        <dt>Contract</dt>
        <dd className="identifier">{current.contractId}</dd>
        <dt>Template</dt>
        <dd className="identifier">{current.templateId}</dd>
        {updateId && (
          <>
            <dt>Last action update</dt>
            <dd className="identifier">{updateId}</dd>
          </>
        )}
      </dl>
    </details>
  );
}
function AgreementForm({
  testIssuer,
  initial,
  busy,
  onSave,
  onCancel,
}: {
  testIssuer?: string | null;
  initial?: Terms;
  busy: boolean;
  onSave: (terms: Terms, reason: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [t, setT] = useState<Terms>(
      () =>
        initial || {
          projectId: "",
          scope: "",
          materialsResponsibility: "",
          laborResponsibility: "",
          disputePath:
            "Both parties discuss the recorded issue and explicitly accept any resolution. No mandatory outside reviewer.",
          totalKobo: "0",
          milestones: [
            { title: "", amountKobo: "0", acceptanceCriteria: "", dueDate: "" },
            { title: "", amountKobo: "0", acceptanceCriteria: "", dueDate: "" },
          ],
        },
    ),
    [amounts, setAmounts] = useState(
      () =>
        initial?.milestones.map((x) =>
          (Number(x.amountKobo) / 100).toString(),
        ) || ["", ""],
    ),
    [why, setWhy] = useState(""),
    [error, setError] = useState("");
  const [protect, setProtect] = useState(!!initial?.testFundingPolicy?.length),
    [fundDays, setFundDays] = useState("3"),
    [recoveryDays, setRecoveryDays] = useState("30"),
    [testUnits, setTestUnits] = useState<string[]>(
      initial?.testFundingPolicy?.map((p) => p.units) || [],
    );
  const field = (key: keyof Terms, value: string) =>
    setT((x) => ({ ...x, [key]: value }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const milestones = t.milestones.map((m, i) => ({
        ...m,
        amountKobo: money(amounts[i]),
      }));
      if (milestones.some((m) => BigInt(m.amountKobo) <= 0n))
        throw new Error("Every milestone needs a positive amount.");
      const totalKobo = milestones
        .reduce((sum, m) => sum + BigInt(m.amountKobo), 0n)
        .toString();
      setError("");
      const testFundingPolicy = protect
        ? milestones.map((_, i) => ({
            milestoneIndex: String(i),
            issuer: testIssuer || "",
            units: testUnits[i] || "100",
            fundBy: new Date(
              Date.now() + Number(fundDays) * 86400000,
            ).toISOString(),
            abandonAfter: new Date(
              Date.now() + Number(recoveryDays) * 86400000,
            ).toISOString(),
            refundWindowSeconds: "86400",
          }))
        : null;
      if (protect && (!testIssuer || Number(recoveryDays) <= Number(fundDays)))
        throw new Error(
          "Choose an available test asset and a recovery deadline after funding is due.",
        );
      await onSave({ ...t, totalKobo, milestones, testFundingPolicy }, why);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <form className="sheet agreement-form" onSubmit={submit}>
      <div className="section-heading">
        <h2>
          {initial
            ? "Both parties must accept changes"
            : "Set clear terms before work begins"}
        </h2>
        {!initial && (
          <button
            type="button"
            onClick={() => {
              const x = example();
              setT(x);
              setAmounts(
                x.milestones.map((m) =>
                  (Number(m.amountKobo) / 100).toString(),
                ),
              );
            }}
          >
            Load fictional example
          </button>
        )}
      </div>
      <p className="small subtle">
        The worker sees all these terms before accepting. Prices are NGN; no
        deposit or funding is implied.
      </p>
      <div className="form-grid">
        <label>
          Project name / reference
          <input
            required
            maxLength={120}
            readOnly={!!initial}
            value={t.projectId}
            onChange={(e) => field("projectId", e.target.value)}
          />
        </label>
        <label className="span-two">
          Scope of work
          <textarea
            aria-label="Scope of work"
            required
            maxLength={2000}
            value={t.scope}
            onChange={(e) => field("scope", e.target.value)}
          />
        </label>
        <label>
          Materials responsibility
          <textarea
            aria-label="Materials responsibility"
            required
            maxLength={2000}
            value={t.materialsResponsibility}
            onChange={(e) => field("materialsResponsibility", e.target.value)}
          />
        </label>
        <label>
          Labor responsibility
          <textarea
            aria-label="Labor responsibility"
            required
            maxLength={2000}
            value={t.laborResponsibility}
            onChange={(e) => field("laborResponsibility", e.target.value)}
          />
        </label>
        <label className="span-two">
          Agreed dispute path
          <textarea
            aria-label="Agreed dispute path"
            required
            maxLength={2000}
            value={t.disputePath}
            onChange={(e) => field("disputePath", e.target.value)}
          />
        </label>
      </div>
      {!initial && (
        <fieldset className="funding-policy">
          <legend>Optional funded test rehearsal</legend>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={protect}
              disabled={!testIssuer}
              onChange={(e) => setProtect(e.target.checked)}
            />
            Use test milestone protection
          </label>
          <p>
            Actual non-redeemable test units will be locked on Canton. They do
            not pay the NGN price. No real deposit is needed.
          </p>
          {!testIssuer && (
            <p className="subtle">
              A supported test issuer must be provisioned before this option is
              available.
            </p>
          )}
          {protect && (
            <>
              <div className="form-grid">
                <label>
                  Fund within (days)
                  <input
                    aria-label="Fund within days"
                    type="number"
                    min="1"
                    max="30"
                    required
                    value={fundDays}
                    onChange={(e) => setFundDays(e.target.value)}
                  />
                </label>
                <label>
                  Recover unused funding after (days)
                  <input
                    aria-label="Recover unused funding after days"
                    type="number"
                    min="2"
                    max="365"
                    required
                    value={recoveryDays}
                    onChange={(e) => setRecoveryDays(e.target.value)}
                  />
                </label>
              </div>
              <p>
                Both parties agree: unstarted work may be cancelled after the
                recovery deadline. Submitted or disputed work cannot be
                reclaimed by the client alone. Refund requests require the other
                party’s acceptance and expire after 24 hours without moving
                funds.
              </p>
            </>
          )}
        </fieldset>
      )}
      <h3>Milestones and inspection standards</h3>
      {t.milestones.map((m, i) => (
        <fieldset key={i}>
          <legend>Milestone {i + 1}</legend>
          <div className="form-grid">
            <label>
              Title
              <input
                required
                value={m.title}
                maxLength={120}
                onChange={(e) =>
                  setT((x) => ({
                    ...x,
                    milestones: x.milestones.map((n, j) =>
                      j === i ? { ...n, title: e.target.value } : n,
                    ),
                  }))
                }
              />
            </label>
            <label>
              Amount (NGN)
              <input
                required
                inputMode="decimal"
                pattern="[0-9]+(\.[0-9]{1,2})?"
                value={amounts[i]}
                onChange={(e) =>
                  setAmounts((x) =>
                    x.map((n, j) => (j === i ? e.target.value : n)),
                  )
                }
              />
            </label>
            {protect && (
              <label>
                Test units for milestone {i + 1}
                <input
                  aria-label={`Test units for milestone ${i + 1}`}
                  type="number"
                  min="1"
                  max="100000000000"
                  step="1"
                  required
                  value={testUnits[i] || "100"}
                  onChange={(e) =>
                    setTestUnits((x) => {
                      const next = [...x];
                      next[i] = e.target.value;
                      return next;
                    })
                  }
                />
                <small>No monetary value; separate from NGN.</small>
              </label>
            )}
            <label>
              Due date
              <input
                type="date"
                required
                min={new Date().toISOString().slice(0, 10)}
                value={m.dueDate}
                onChange={(e) =>
                  setT((x) => ({
                    ...x,
                    milestones: x.milestones.map((n, j) =>
                      j === i ? { ...n, dueDate: e.target.value } : n,
                    ),
                  }))
                }
              />
            </label>
            <label className="span-two">
              What counts as done?
              <textarea
                aria-label="What counts as done?"
                required
                maxLength={2000}
                value={m.acceptanceCriteria}
                onChange={(e) =>
                  setT((x) => ({
                    ...x,
                    milestones: x.milestones.map((n, j) =>
                      j === i
                        ? { ...n, acceptanceCriteria: e.target.value }
                        : n,
                    ),
                  }))
                }
              />
            </label>
          </div>
        </fieldset>
      ))}
      <button
        type="button"
        disabled={t.milestones.length >= 12}
        onClick={() => {
          setT((x) => ({
            ...x,
            milestones: [
              ...x.milestones,
              {
                title: "",
                amountKobo: "0",
                acceptanceCriteria: "",
                dueDate: "",
              },
            ],
          }));
          setAmounts((x) => [...x, ""]);
        }}
      >
        Add milestone
      </button>
      {initial && (
        <label>
          Reason for this change
          <textarea
            aria-label="Reason for this change"
            required
            value={why}
            onChange={(e) => setWhy(e.target.value)}
          />
        </label>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="form-footer">
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        <button className="primary" disabled={busy}>
          {busy
            ? "Recording on Canton…"
            : initial
              ? "Propose amended terms"
              : "Create proposal and invite worker"}
        </button>
      </div>
    </form>
  );
}
