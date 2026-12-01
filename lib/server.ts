import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { cookies } from "next/headers";
import type { Agreement, Contract, Role, Terms } from "./types";
import * as store from "./storage.mjs";
import { boundedBytes } from "./request.mjs";
export type Profile = {
  party: string;
  userId: string;
  alias: string;
  salt: string;
  passwordHash: string;
  token: string;
  ledgerUrl?: string;
};
export type Config = {
  baseUrl: string;
  packageId: string;
  previousPackageIds?: string[];
  network: string;
  networkKind?: "LocalNet" | "Sandbox";
  testIssuerParty?: string;
  profiles: Record<Role, Profile>;
};
const pendingCommands = new Map<string, Promise<any>>();
const local = path.resolve(process.env.RETAINFLOW_LOCAL_DIR || ".local");
export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "",
  ) {
    super(message);
  }
}
export async function config(): Promise<Config> {
  let c: Config;
  try {
    c = JSON.parse(await readFile(path.join(local, "demo.json"), "utf8"));
  } catch {
    throw new AppError(
      503,
      "Local rehearsal is not configured. Run the setup commands in the README.",
      "SETUP_REQUIRED",
    );
  }
  if (!["http://127.0.0.1:17575", "http://127.0.0.1:23975"].includes(c.baseUrl))
    throw new AppError(
      503,
      "The configured ledger endpoint is not on the approved local network list.",
    );
  return c;
}
export function checkOrigin(request: Request) {
  const origin = request.headers.get("origin") || "";
  const allowed = ["http://127.0.0.1:3150", "http://localhost:3150"];
  if (
    !allowed.includes(origin) ||
    new URL(origin).host !== request.headers.get("host")
  )
    throw new AppError(403, "Request origin did not match this app.");
}
export async function limitedBytes(request: Request, limit: number) {
  return boundedBytes(
    request,
    limit,
    () => new AppError(413, "The request is too large."),
  );
}
export async function body(request: Request) {
  try {
    return JSON.parse((await limitedBytes(request, 65536)).toString("utf8"));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, "The form could not be read.");
  }
}
export function workspaceIdentity(
  role: Role,
  profile: Profile,
  config: Config,
) {
  return {
    role,
    alias: profile.alias,
    party: profile.party,
    network: config.network,
    testIssuerParty: config.testIssuerParty || null,
  };
}
export async function login(role: unknown, password: unknown) {
  if (!store.loginAllowed())
    throw new AppError(429, "Too many sign-in attempts. Wait a minute.");
  if (
    (role !== "client" && role !== "contractor") ||
    typeof password !== "string" ||
    password.length > 256
  )
    throw new AppError(401, "Check your account and password.");
  const c = await config(),
    p = c.profiles[role];
  const hash = scryptSync(password, p.salt, 32);
  if (!timingSafeEqual(hash, Buffer.from(p.passwordHash, "hex")))
    throw new AppError(401, "Check your account and password.");
  const id = randomBytes(32).toString("base64url");
  store.addSession(id, role, p, Date.now() + 2 * 3600000);
  store.audit({ event: "session-created", role, party: p.party });
  (await cookies()).set("rf-session", id, {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: 7200,
    secure: process.env.RETAINFLOW_SECURE_COOKIES === "true",
  });
  return workspaceIdentity(role, p, c);
}
export async function logout() {
  const jar = await cookies();
  store.removeSession(jar.get("rf-session")?.value || "");
  jar.delete("rf-session");
}
export async function identity() {
  const id = (await cookies()).get("rf-session")?.value || "",
    session = store.session(id);
  if (!session) {
    store.removeSession(id);
    throw new AppError(401, "Sign in to your account.");
  }
  const c = await config();
  const role = session.role as Role,
    profile = c.profiles[role];
  if (
    !profile ||
    profile.party !== session.party ||
    profile.userId !== session.user_id
  )
    throw new AppError(401, "Your account mapping changed. Sign in again.");
  return { role, profile, c };
}
export async function ledger(
  c: Config,
  p: Profile,
  endpoint: string,
  data?: unknown,
) {
  let response: Response;
  try {
    const endpointBase = p.ledgerUrl || c.baseUrl;
    if (
      ![
        "http://127.0.0.1:17575",
        "http://127.0.0.1:23975",
        "http://127.0.0.1:22975",
      ].includes(endpointBase)
    )
      throw new AppError(503, "Unapproved participant endpoint.");
    response = await fetch(endpointBase + endpoint, {
      method: data === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${p.token}`,
        "Content-Type": "application/json",
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      cache: "no-store",
      signal: AbortSignal.timeout(45000),
    });
  } catch {
    throw new AppError(
      503,
      "The ledger response is uncertain. Refresh the job before retrying; keep the same request ID.",
      "OUTCOME_UNKNOWN",
    );
  }
  let result: any;
  try {
    result = await response.json();
  } catch {
    throw new AppError(
      503,
      "The ledger returned an unreadable response.",
      "OUTCOME_UNKNOWN",
    );
  }
  if (!response.ok)
    throw new AppError(
      response.status >= 500 ? 503 : 409,
      response.status === 401
        ? "Ledger credentials expired. Restart the local token issuer; keep the existing accounts."
        : "The ledger refused this action. Refresh the job and check its current status.",
      response.status >= 500
        ? "OUTCOME_UNKNOWN"
        : result.code || "LEDGER_REJECTED",
    );
  return result;
}
export async function contracts(c: Config, p: Profile): Promise<Contract[]> {
  const packageIds = new Set([c.packageId, ...(c.previousPackageIds || [])]);
  const end = await ledger(c, p, "/v2/state/ledger-end");
  const rows = await ledger(c, p, "/v2/state/active-contracts", {
    activeAtOffset: end.offset,
    eventFormat: { filtersByParty: { [p.party]: {} }, verbose: true },
  });
  return (Array.isArray(rows) ? rows : []).flatMap((r: any) => {
    const e =
      r.contractEntry?.JsActiveContract?.createdEvent ||
      r.contractEntry?.ActiveContract?.createdEvent;
    return e && packageIds.has(e.templateId.split(":")[0]) ? [e] : [];
  });
}
function text(value: unknown, name: string, max = 2000) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new AppError(
      400,
      `${name} is required and must be shorter than ${max + 1} characters.`,
    );
  return value.trim();
}
function kobo(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^\d{1,12}$/.test(value) ||
    BigInt(value) <= 0n
  )
    throw new AppError(400, "Enter a positive amount in kobo.");
  return value;
}
export function validTerms(value: any, trustedIssuer?: string): Terms {
  if (
    !value ||
    !Array.isArray(value.milestones) ||
    value.milestones.length < 1 ||
    value.milestones.length > 12
  )
    throw new AppError(400, "Add between one and twelve milestones.");
  const milestones = value.milestones.map((m: any) => {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(m.dueDate) ||
      !Number.isFinite(Date.parse(m.dueDate))
    )
      throw new AppError(400, "Choose a valid milestone date.");
    return {
      title: text(m.title, "Milestone title", 120),
      amountKobo: kobo(m.amountKobo),
      acceptanceCriteria: text(m.acceptanceCriteria, "Acceptance criteria"),
      dueDate: m.dueDate,
    };
  });
  const totalKobo = kobo(value.totalKobo);
  if (
    BigInt(totalKobo) > 100000000000n ||
    milestones.reduce((a: bigint, m: any) => a + BigInt(m.amountKobo), 0n) !==
      BigInt(totalKobo)
  )
    throw new AppError(
      400,
      "Milestone amounts must add up exactly to the project total.",
    );
  return {
    projectId: text(value.projectId, "Project reference", 120),
    scope: text(value.scope, "Scope"),
    materialsResponsibility: text(
      value.materialsResponsibility,
      "Materials responsibility",
    ),
    laborResponsibility: text(
      value.laborResponsibility,
      "Labor responsibility",
    ),
    disputePath: text(value.disputePath, "Dispute path"),
    totalKobo,
    milestones,
    testFundingPolicy:
      value.testFundingPolicy == null
        ? null
        : validatePolicies(
            value.testFundingPolicy,
            milestones.length,
            trustedIssuer,
          ),
  };
}
function validatePolicies(values: any, count: number, issuer?: string) {
  if (!issuer)
    throw new AppError(
      503,
      "The supported test issuer has not been provisioned.",
    );
  if (!Array.isArray(values) || !values.length || values.length > count)
    throw new AppError(400, "Choose valid test-funded milestones.");
  const used = new Set<string>();
  return values.map((v) => {
    const index = String(v.milestoneIndex),
      units = String(v.units),
      fund = Date.parse(v.fundBy),
      abandon = Date.parse(v.abandonAfter),
      window = String(v.refundWindowSeconds);
    if (
      !/^\d{1,2}$/.test(index) ||
      Number(index) >= count ||
      used.has(index) ||
      !/^\d{1,12}$/.test(units) ||
      BigInt(units) <= 0n ||
      BigInt(units) > 100000000000n ||
      !Number.isFinite(fund) ||
      fund <= Date.now() + 60000 ||
      !Number.isFinite(abandon) ||
      abandon <= fund ||
      abandon > Date.now() + 366 * 86400000 ||
      !/^\d{1,6}$/.test(window) ||
      Number(window) < 60 ||
      Number(window) > 604800
    )
      throw new AppError(
        400,
        "Check test-unit amounts and agreed funding/recovery deadlines.",
      );
    used.add(index);
    return {
      milestoneIndex: index,
      issuer,
      units,
      fundBy: new Date(fund).toISOString(),
      abandonAfter: new Date(abandon).toISOString(),
      refundWindowSeconds: window,
    };
  });
}
export async function submitAction(input: any) {
  return durableAction(input, async (p, c, role) => {
    let command: any;
    if (input.operation === "create") {
      if (role !== "client")
        throw new AppError(403, "Only the client creates a project proposal.");
      command = {
        CreateCommand: {
          templateId: `${c.packageId}:RetainFlow.Agreement:Proposal`,
          createArguments: {
            client: p.party,
            contractor: c.profiles.contractor.party,
            terms: validTerms(input.terms, c.testIssuerParty),
            expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
          },
        },
      };
    } else {
      const current = (await contracts(c, p)).find(
        (x) => x.contractId === input.contractId,
      );
      if (!current)
        throw new AppError(
          409,
          "This version of the job is no longer active. Refresh it.",
        );
      const template = current.templateId.split(":").at(-1);
      const choice = text(input.choice, "Action", 60);
      const allowed: Record<string, string[]> = {
        Proposal: role === "client" ? ["Withdraw"] : ["Accept", "Decline"],
        Agreement:
          role === "client"
            ? [
                "ApproveWork",
                "RequestCorrection",
                "OpenDispute",
                "RespondToDispute",
                "ReportPayment",
                "ProposeJointAction",
              ]
            : [
                "SubmitWork",
                "OpenDispute",
                "RespondToDispute",
                "AcknowledgePayment",
                "RejectPaymentReport",
                "ProposeJointAction",
              ],
        JointActionProposal: [
          "AcceptJointAction",
          "RejectJointAction",
          "WithdrawJointAction",
        ],
      };
      if (!allowed[template || ""]?.includes(choice))
        throw new AppError(403, "Your account cannot perform that action.");
      const a = input.arguments || {},
        args: any = {};
      if (
        [
          "SubmitWork",
          "ApproveWork",
          "RequestCorrection",
          "OpenDispute",
          "RespondToDispute",
          "ReportPayment",
          "AcknowledgePayment",
          "RejectPaymentReport",
        ].includes(choice)
      ) {
        if (!/^\d{1,2}$/.test(String(a.milestoneIndex)))
          throw new AppError(400, "Choose a milestone.");
        args.milestoneIndex = String(a.milestoneIndex);
      }
      if (
        [
          "Decline",
          "Withdraw",
          "RequestCorrection",
          "OpenDispute",
          "RespondToDispute",
          "RejectPaymentReport",
          "RejectJointAction",
          "WithdrawJointAction",
        ].includes(choice)
      )
        args.reason = text(a.reason, "Reason");
      if (choice === "OpenDispute") args.raisedBy = p.party;
      if (choice === "RespondToDispute") args.respondedBy = p.party;
      if (choice === "ReportPayment")
        args.reference = text(a.reference, "Payment reference", 200);
      if (choice === "SubmitWork") {
        const reference = text(a.storageReference, "Evidence reference", 120);
        if (!/^private:[a-f0-9-]{36}$/.test(reference))
          throw new AppError(400, "Upload your evidence first.");
        const meta = store.evidence(reference.slice(8), p.party);
        if (
          !meta ||
          meta.contract_id !== current.contractId ||
          meta.sha256 !== a.sha256 ||
          meta.uploader_party !== p.party
        )
          throw new AppError(
            403,
            "Evidence does not belong to this work submission.",
          );
        args.sha256 = meta.sha256;
        args.storageReference = reference;
        args.notes = text(a.notes, "Completion notes");
      }
      if (choice === "ProposeJointAction") {
        args.proposedBy = p.party;
        if (a.kind === "close") args.action = { tag: "FinishJob", value: {} };
        else if (a.kind === "settle")
          args.action = {
            tag: "SettleDispute",
            value: {
              index: String(a.milestoneIndex),
              approved: a.approve === true,
              explanation: text(a.reason, "Resolution reason"),
            },
          };
        else if (a.kind === "amend")
          args.action = {
            tag: "ChangeTerms",
            value: {
              replacement: validTerms(a.terms, c.testIssuerParty),
              explanation: text(a.reason, "Amendment reason"),
            },
          };
        else throw new AppError(400, "Unknown joint proposal.");
      }
      command = {
        ExerciseCommand: {
          templateId: current.templateId,
          contractId: current.contractId,
          choice,
          choiceArgument: args,
        },
      };
    }
    return command;
  });
}
function resultOf(transaction: any) {
  return {
    updateId: transaction.updateId,
    offset: transaction.offset,
    events: transaction.events,
  };
}
function findTransaction(value: any, commandId: string): any {
  if (!value || typeof value !== "object") return null;
  if (
    value.commandId === commandId &&
    value.updateId &&
    Array.isArray(value.events)
  )
    return value;
  for (const item of Object.values(value)) {
    const found = findTransaction(item, commandId);
    if (found) return found;
  }
  return null;
}
async function reconcile(c: Config, p: Profile, row: any, commandId: string) {
  if (!row.begin_offset) return null;
  const end = await ledger(c, p, "/v2/state/ledger-end");
  if (BigInt(end.offset) <= BigInt(row.begin_offset)) return null;
  const updates = await ledger(c, p, "/v2/updates", {
    beginExclusive: row.begin_offset,
    endInclusive: end.offset,
    updateFormat: {
      includeTransactions: {
        eventFormat: { filtersByParty: { [p.party]: {} }, verbose: true },
        transactionShape: "TRANSACTION_SHAPE_ACS_DELTA",
      },
    },
  });
  const tx = findTransaction(updates, commandId);
  return tx ? resultOf(tx) : null;
}
export async function durableAction(
  input: any,
  build: (p: Profile, c: Config, role: Role) => Promise<any>,
) {
  const { role, profile: p, c } = await identity();
  const id = text(input.commandId, "Request ID", 80);
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(id))
    throw new AppError(400, "Invalid request ID.");
  const key = store.hash(c.network + "|" + p.party + "|" + id),
    digest = store.hash(store.canonical(input));
  if (!store.operation(key) && store.recentCommandCount(p.party) >= 90)
    throw new AppError(
      429,
      "Too many commands. Wait a minute before starting another request.",
    );
  const row = store.prepareOperation(key, digest, input, p.party);
  if (row.digest !== digest)
    throw new AppError(
      409,
      "This request ID was already used for a different action.",
    );
  if (row.status === "COMMITTED") return row.result;
  if (row.status === "REJECTED")
    throw new AppError(row.error.status, row.error.message, row.error.code);
  if (pendingCommands.has(key)) return pendingCommands.get(key);
  const run = (async () => {
    const commandId = `rf-${role}-${id}`;
    if (!store.claimOperation(key))
      throw new AppError(
        409,
        "This request is being checked. Retry with the same request ID.",
        "OPERATION_IN_PROGRESS",
      );
    try {
      const leased = store.operation(key);
      if (leased.status === "COMMITTED") return leased.result;
      if (leased.status === "REJECTED")
        throw new AppError(
          leased.error.status,
          leased.error.message,
          leased.error.code,
        );
      let envelope = leased.command;
      const deduplicationSeconds = c.networkKind === "LocalNet" ? 30 : 120;
      if (envelope) {
        const recovered = await reconcile(c, p, leased, commandId);
        if (recovered) {
          store.finishOperation(key, recovered);
          return recovered;
        }
        const submittedWith = Number(
          envelope.commands.deduplicationPeriod?.DeduplicationDuration?.value
            ?.seconds ?? deduplicationSeconds,
        );
        const retryWindow =
          (Math.min(submittedWith, deduplicationSeconds) - 10) * 1000;
        if (
          !Number.isFinite(retryWindow) ||
          Date.now() - (leased.submitted_at || leased.created) >= retryWindow
        )
          throw new AppError(
            503,
            "The outcome is still unverified. Keep this request ID and check it again.",
            "OUTCOME_UNKNOWN",
          );
      }
      if (!envelope) {
        const command = await build(p, c, role),
          end = await ledger(c, p, "/v2/state/ledger-end");
        envelope = {
          commands: {
            commandId,
            userId: p.userId,
            actAs: [p.party],
            deduplicationPeriod: {
              DeduplicationDuration: {
                value: { seconds: String(deduplicationSeconds), nanos: 0 },
              },
            },
            commands: [command],
          },
        };
        store.setCommand(key, envelope, end.offset);
      }
      let response;
      try {
        response = await ledger(
          c,
          p,
          "/v2/commands/submit-and-wait-for-transaction",
          envelope,
        );
      } catch (error) {
        const fresh = store.operation(key);
        const recovered = await reconcile(c, p, fresh, commandId).catch(
          () => null,
        );
        if (recovered) {
          store.finishOperation(key, recovered);
          return recovered;
        }
        throw error;
      }
      const result = resultOf(response.transaction);
      store.finishOperation(key, result);
      return result;
    } catch (error) {
      const e =
        error instanceof AppError
          ? error
          : new AppError(
              503,
              "The request outcome needs verification.",
              "OUTCOME_UNKNOWN",
            );
      store.failOperation(
        key,
        e,
        e.code === "OUTCOME_UNKNOWN" || e.code === "DUPLICATE_COMMAND",
      );
      throw e;
    } finally {
      store.releaseLease(key);
    }
  })();
  pendingCommands.set(key, run);
  try {
    return await run;
  } finally {
    pendingCommands.delete(key);
  }
}
export async function operationStatus(id: string) {
  const { profile: p, c } = await identity();
  const row = store.operation(store.hash(c.network + "|" + p.party + "|" + id));
  if (!row) throw new AppError(404, "Request not found.");
  return {
    status: row.status,
    result: row.result,
    error: row.error,
    updatedAt: new Date(row.updated).toISOString(),
  };
}
export async function upload(request: Request) {
  const { profile: p, c } = await identity();
  if (
    Number(request.headers.get("content-length") || 0) >
    5 * 1024 * 1024 + 65536
  )
    throw new AppError(413, "Evidence must be 5 MB or smaller.");
  const bounded = await limitedBytes(request, 5 * 1024 * 1024 + 65536);
  const form = await new Response(new Uint8Array(bounded), {
      headers: { "Content-Type": request.headers.get("content-type") || "" },
    }).formData(),
    file = form.get("file"),
    contractId = String(form.get("contractId") || "");
  if (!(file instanceof File) || file.size === 0 || file.size > 5 * 1024 * 1024)
    throw new AppError(400, "Choose a file up to 5 MB.");
  const current = (await contracts(c, p)).find(
    (x) => x.contractId === contractId,
  );
  if (!current)
    throw new AppError(403, "Refresh the job before uploading evidence.");
  const data = Buffer.from(await file.arrayBuffer());
  const png = data
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = data[0] === 255 && data[1] === 216 && data[2] === 255;
  const plain =
    file.type === "text/plain" &&
    !data.includes(0) &&
    !data.toString("utf8").includes("\uFFFD");
  if (!png && !jpeg && !plain)
    throw new AppError(400, "Use a PNG, JPEG, or plain text evidence note.");
  const id = crypto.randomUUID(),
    sha256 = createHash("sha256").update(data).digest("hex");
  const a = (current.createArgument.prior ||
    current.createArgument) as Agreement;
  store.putEvidence(
    id,
    contractId,
    a.client,
    a.contractor,
    p.party,
    sha256,
    png ? "image/png" : jpeg ? "image/jpeg" : "text/plain",
    data,
  );
  store.audit({ event: "evidence-uploaded", id, party: p.party, sha256 });
  return { storageReference: "private:" + id, sha256 };
}
export async function download(id: string) {
  const { profile: p } = await identity();
  if (!/^[a-f0-9-]{36}$/.test(id))
    throw new AppError(404, "Evidence not found.");
  const meta =
    store.evidence(id, p.party, true) ||
    (await readLegacyEvidence(id, p.party));
  if (!meta) throw new AppError(404, "Evidence not found.");
  const data = Buffer.from(meta.content as Uint8Array);
  if (createHash("sha256").update(data).digest("hex") !== meta.sha256)
    throw new AppError(
      409,
      "The evidence no longer matches its recorded hash.",
    );
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": String(meta.mime),
      "Content-Disposition": 'attachment; filename="work-evidence"',
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
async function readLegacyEvidence(id: string, party: string) {
  const filename = path.join(local, "evidence", id);
  try {
    const { parties, sha256, mime } = JSON.parse(
      await readFile(filename + ".json", "utf8"),
    );
    if (!Array.isArray(parties) || !parties.includes(party)) return undefined;
    if (
      !/^[a-f0-9]{64}$/.test(sha256) ||
      !["image/png", "image/jpeg", "text/plain"].includes(mime)
    )
      return undefined;
    return { sha256, mime, content: await readFile(filename) };
  } catch {
    return undefined;
  }
}
