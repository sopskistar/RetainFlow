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
type Profile = {
  party: string;
  userId: string;
  alias: string;
  salt: string;
  passwordHash: string;
  token: string;
};
type Config = {
  baseUrl: string;
  packageId: string;
  network: string;
  profiles: Record<Role, Profile>;
};
type Session = { role: Role; expires: number };
type Globals = {
  sessions: Map<string, Session>;
  logins: number[];
  commands: Map<
    string,
    { digest: string; result?: unknown; pending?: Promise<unknown> }
  >;
};
const globalState = globalThis as typeof globalThis & { retainflow?: Globals };
const state: Globals = (globalState.retainflow ??= {
  sessions: new Map(),
  logins: [],
  commands: new Map(),
});
const local = path.join(process.cwd(), ".local");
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
  if (c.baseUrl !== "http://127.0.0.1:17575")
    throw new AppError(
      503,
      "This rehearsal build only connects to its local sandbox.",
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
export async function body(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > 65536)
    throw new AppError(413, "The form is too large.");
  const text = await request.text();
  if (text.length > 65536) throw new AppError(413, "The form is too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError(400, "The form could not be read.");
  }
}
export async function login(role: unknown, password: unknown) {
  state.logins = state.logins.filter((t) => t > Date.now() - 60000);
  if (state.logins.length >= 20)
    throw new AppError(429, "Too many sign-in attempts. Wait a minute.");
  state.logins.push(Date.now());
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
  state.sessions.set(id, { role, expires: Date.now() + 2 * 3600000 });
  (await cookies()).set("rf-session", id, {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: 7200,
    secure: false,
  });
  return { role, alias: p.alias, party: p.party };
}
export async function logout() {
  const jar = await cookies();
  state.sessions.delete(jar.get("rf-session")?.value || "");
  jar.delete("rf-session");
}
export async function identity() {
  const id = (await cookies()).get("rf-session")?.value || "",
    session = state.sessions.get(id);
  if (!session || session.expires < Date.now()) {
    state.sessions.delete(id);
    throw new AppError(401, "Sign in to your account.");
  }
  const c = await config();
  return { role: session.role, profile: c.profiles[session.role], c };
}
export async function ledger(
  c: Config,
  p: Profile,
  endpoint: string,
  data?: unknown,
) {
  let response: Response;
  try {
    response = await fetch(c.baseUrl + endpoint, {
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
      result.code || "LEDGER_REJECTED",
    );
  return result;
}
export async function contracts(c: Config, p: Profile): Promise<Contract[]> {
  const end = await ledger(c, p, "/v2/state/ledger-end");
  const rows = await ledger(c, p, "/v2/state/active-contracts", {
    activeAtOffset: end.offset,
    eventFormat: { filtersByParty: { [p.party]: {} }, verbose: true },
  });
  return (Array.isArray(rows) ? rows : []).flatMap((r: any) => {
    const e =
      r.contractEntry?.JsActiveContract?.createdEvent ||
      r.contractEntry?.ActiveContract?.createdEvent;
    return e && e.templateId.startsWith(c.packageId + ":") ? [e] : [];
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
export function validTerms(value: any): Terms {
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
  };
}
export async function submitAction(input: any) {
  const { role, profile: p, c } = await identity();
  const id = text(input.commandId, "Request ID", 80);
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(id))
    throw new AppError(400, "Invalid request ID.");
  const commandId = `rf-${role}-${id}`;
  const digest = createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex");
  const key = role + ":" + id,
    old = state.commands.get(key);
  if (old && old.digest !== digest)
    throw new AppError(
      409,
      "This request ID was already used for a different action.",
    );
  if (old?.result) return old.result;
  if (old?.pending) return old.pending;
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
          terms: validTerms(input.terms),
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
      const meta = JSON.parse(
        await readFile(
          path.join(local, "evidence", reference.slice(8) + ".json"),
          "utf8",
        ),
      );
      if (
        meta.contractId !== current.contractId ||
        !meta.parties.includes(p.party) ||
        meta.sha256 !== a.sha256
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
            replacement: validTerms(a.terms),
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
  const record: {
    digest: string;
    result?: unknown;
    pending?: Promise<unknown>;
  } = { digest };
  state.commands.set(key, record);
  record.pending = (async () => {
    const response = await ledger(
      c,
      p,
      "/v2/commands/submit-and-wait-for-transaction",
      {
        commands: {
          commandId,
          userId: p.userId,
          actAs: [p.party],
          commands: [command],
        },
      },
    );
    const result = {
      updateId: response.transaction.updateId,
      offset: response.transaction.offset,
      events: response.transaction.events,
    };
    record.result = result;
    return result;
  })();
  try {
    return await record.pending;
  } finally {
    record.pending = undefined;
  }
}
export async function upload(request: Request) {
  const { profile: p, c } = await identity();
  if (
    Number(request.headers.get("content-length") || 0) >
    5 * 1024 * 1024 + 65536
  )
    throw new AppError(413, "Evidence must be 5 MB or smaller.");
  const form = await request.formData(),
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
  await mkdir(path.join(local, "evidence"), { recursive: true });
  await writeFile(path.join(local, "evidence", id), data, {
    mode: 0o600,
    flag: "wx",
  });
  await writeFile(
    path.join(local, "evidence", id + ".json"),
    JSON.stringify({
      contractId,
      parties: [a.client, a.contractor],
      sha256,
      size: data.length,
      mime: png ? "image/png" : jpeg ? "image/jpeg" : "text/plain",
    }),
    { mode: 0o600, flag: "wx" },
  );
  return { storageReference: "private:" + id, sha256 };
}
export async function download(id: string) {
  const { profile: p } = await identity();
  if (!/^[a-f0-9-]{36}$/.test(id))
    throw new AppError(404, "Evidence not found.");
  let meta: any, data: Buffer;
  try {
    meta = JSON.parse(
      await readFile(path.join(local, "evidence", id + ".json"), "utf8"),
    );
    data = await readFile(path.join(local, "evidence", id));
  } catch {
    throw new AppError(404, "Evidence not found.");
  }
  if (!meta.parties.includes(p.party))
    throw new AppError(404, "Evidence not found.");
  if (createHash("sha256").update(data).digest("hex") !== meta.sha256)
    throw new AppError(
      409,
      "The evidence no longer matches its recorded hash.",
    );
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": meta.mime,
      "Content-Disposition": 'attachment; filename="work-evidence"',
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
