import { randomBytes, createHmac, scryptSync } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const root = path.resolve(import.meta.dirname, "..");
const local = path.resolve(
  process.env.RETAINFLOW_LOCAL_DIR || path.join(root, ".local"),
);
await mkdir(local, { recursive: true, mode: 0o700 });
const secretsPath = path.join(local, "sandbox-secrets.json");
let secrets;
try {
  secrets = JSON.parse(await readFile(secretsPath, "utf8"));
} catch {
  secrets = { ledgerSecret: randomBytes(32).toString("hex") };
  await writeFile(secretsPath, JSON.stringify(secrets), { mode: 0o600 });
}
if (process.argv[2] === "init") {
  await writeFile(
    path.join(local, "auth.conf"),
    `canton.participants.sandbox.ledger-api {
    auth-services = [{ type = unsafe-jwt-hmac-256, target-audience = "retainflow-local", secret = "${secrets.ledgerSecret}" }]
    user-management-service.additional-admin-user-id = "retainflow-bootstrap"
  }
  `,
    { mode: 0o600 },
  );
  console.log(
    "Project-local sandbox auth configuration ready. No credentials printed.",
  );
  process.exit(0);
}
let saved;
try {
  saved = JSON.parse(await readFile(path.join(local, "demo.json"), "utf8"));
} catch {}
const action = process.argv[2] || "provision";
const useLocalnet =
  action.endsWith("-localnet") ||
  (saved?.networkKind === "LocalNet" && ["deploy", "refresh"].includes(action));
const base = useLocalnet ? "http://127.0.0.1:23975" : "http://127.0.0.1:17575";
const adminUser = useLocalnet ? "ledger-api-user" : "retainflow-bootstrap";
const secret = useLocalnet ? "unsafe" : secrets.ledgerSecret;
const audience = useLocalnet
  ? "https://canton.network.global"
  : "retainflow-local";
function jwt(sub) {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url",
  );
  const p = Buffer.from(
    JSON.stringify({
      sub,
      aud: audience,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 240,
    }),
  ).toString("base64url");
  return `${h}.${p}.${createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url")}`;
}
async function api(
  endpoint,
  body,
  token = jwt(adminUser),
  binary = false,
  endpointBase = base,
) {
  const r = await fetch(endpointBase + endpoint, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": binary ? "application/octet-stream" : "application/json",
    },
    body: body ? (binary ? body : JSON.stringify(body)) : undefined,
    signal: AbortSignal.timeout(90000),
  });
  const text = await r.text();
  if (!r.ok)
    throw new Error(`${endpoint}: HTTP ${r.status}: ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : {};
}
const dar = path.join(root, "contracts/.daml/dist/retainflow-0.5.0.dar");
if (process.argv[2] === "refresh") {
  const file = path.join(local, "demo.json"),
    c = JSON.parse(await readFile(file, "utf8"));
  for (const p of Object.values(c.profiles)) p.token = jwt(p.userId);
  await writeFile(file, JSON.stringify(c, null, 2), { mode: 0o600 });
  console.log(
    "Local role tokens refreshed for four minutes; parties and data preserved.",
  );
  process.exit(0);
}
const result = spawnSync(
  "python3",
  [
    "-c",
    'import zipfile,re,sys; z=zipfile.ZipFile(sys.argv[1]); m=z.read("META-INF/MANIFEST.MF").decode().replace("\\r\\n ", "").replace("\\n ", ""); print(re.search(r"Main-Dalf: .*?-([a-f0-9]{64})\\.dalf",m).group(1))',
    dar,
  ],
  { encoding: "utf8" },
);
if (result.status !== 0)
  throw new Error("Build contracts 0.5.0 before provisioning.");
const packageId = result.stdout.trim();
const archive = await readFile(dar);
for (const endpointBase of useLocalnet
  ? [base, "http://127.0.0.1:22975"]
  : [base]) {
  for (let attempt = 1; ; attempt++) {
    try {
      await api("/v2/packages", archive, undefined, true, endpointBase);
      console.log(`RetainFlow DAR uploaded at ${endpointBase}.`);
      break;
    } catch (error) {
      const transient =
        /HTTP (429|502|503|504)\b/.test(error.message) ||
        error.name === "TimeoutError" ||
        error instanceof TypeError;
      if (!transient || attempt === 4) throw error;
      // Re-uploading the same DAR is safe. Do not retry party allocation or mint here.
      await delay(attempt * 3000);
    }
  }
}
if (action === "deploy" || action === "deploy-localnet") {
  const file = path.join(local, "demo.json"),
    c = JSON.parse(await readFile(file, "utf8"));
  registerUpgrade(c);
  await writeFile(file, JSON.stringify(c, null, 2), { mode: 0o600 });
  console.log(
    "Updated contract package; existing parties and accounts preserved.",
  );
  process.exit(0);
}
if (useLocalnet && saved?.networkKind === "LocalNet") {
  for (const p of Object.values(saved.profiles))
    await api(
      `/v2/users/${p.userId}/rights`,
      undefined,
      undefined,
      false,
      p.ledgerUrl || base,
    );
  registerUpgrade(saved);
  for (const p of Object.values(saved.profiles)) p.token = jwt(p.userId);
  await writeFile(
    path.join(local, "demo.json"),
    JSON.stringify(saved, null, 2),
    { mode: 0o600 },
  );
  console.log(
    "Existing LocalNet users, party mappings, balances and passwords preserved; package updated.",
  );
  process.exit(0);
}
let credentials;
try {
  credentials = JSON.parse(
    await readFile(path.join(local, "demo-passwords.json"), "utf8"),
  );
} catch {
  credentials = {
    client: randomBytes(15).toString("base64url"),
    contractor: randomBytes(15).toString("base64url"),
  };
  await writeFile(
    path.join(local, "demo-passwords.json"),
    JSON.stringify(credentials, null, 2),
    { mode: 0o600 },
  );
}
const profiles = {};
for (const [role, alias] of [
  ["client", "Brother as client"],
  ["contractor", "Hired painter"],
]) {
  const userId = `retainflow-${role}`;
  const endpointBase =
    useLocalnet && role === "contractor" ? "http://127.0.0.1:22975" : base;
  try {
    await api(
      "/v2/users",
      { user: { id: userId }, rights: [] },
      undefined,
      false,
      endpointBase,
    );
  } catch (e) {
    if (!String(e).includes("ALREADY_EXISTS")) throw e;
  }
  const allocated = await api(
    "/v2/parties",
    {
      partyIdHint: `rf-app-${role}-${randomBytes(4).toString("hex")}`,
      userId,
    },
    undefined,
    false,
    endpointBase,
  );
  const salt = randomBytes(16).toString("hex");
  profiles[role] = {
    party: allocated.partyDetails.party,
    userId,
    alias,
    salt,
    passwordHash: scryptSync(credentials[role], salt, 32).toString("hex"),
    token: jwt(userId),
    ledgerUrl: endpointBase,
  };
}
const issuerUser = "retainflow-test-issuer";
try {
  await api("/v2/users", { user: { id: issuerUser }, rights: [] });
} catch (e) {
  if (!String(e).includes("ALREADY_EXISTS")) throw e;
}
const allocatedIssuer = await api("/v2/parties", {
  partyIdHint: `rf-test-issuer-${randomBytes(4).toString("hex")}`,
  userId: issuerUser,
});
const testIssuerParty = allocatedIssuer.partyDetails.party;
const issuerToken = jwt(issuerUser);
const mintCommandId = crypto.randomUUID();
const beforeMint = await api("/v2/state/ledger-end", undefined, issuerToken);
const mint = await api(
  "/v2/commands/submit-and-wait-for-transaction",
  {
    commands: {
      commandId: mintCommandId,
      userId: issuerUser,
      actAs: [testIssuerParty],
      commands: [
        {
          CreateCommand: {
            templateId: `${packageId}:RetainFlow.TestFunding:TestHolding`,
            createArguments: {
              issuer: testIssuerParty,
              owner: profiles.client.party,
              units: "10000",
            },
          },
        },
      ],
    },
  },
  issuerToken,
)
  .then(({ transaction }) => transaction)
  .catch(async (error) => {
    // The HTTP request can time out while Canton is still sequencing the mint.
    // Reconcile the original command by ID, without submitting a second mint.
    for (let attempt = 0; attempt < 8; attempt++) {
      await delay(2500);
      try {
        const token = jwt(issuerUser);
        const end = await api("/v2/state/ledger-end", undefined, token);
        if (BigInt(end.offset) <= BigInt(beforeMint.offset)) continue;
        const updates = await api(
          "/v2/updates",
          {
            beginExclusive: beforeMint.offset,
            endInclusive: end.offset,
            updateFormat: {
              includeTransactions: {
                eventFormat: {
                  filtersByParty: { [testIssuerParty]: {} },
                  verbose: true,
                },
                transactionShape: "TRANSACTION_SHAPE_ACS_DELTA",
              },
            },
          },
          token,
        );
        const committed = findMint(updates, mintCommandId);
        if (committed) return committed;
      } catch {
        // Temporary unavailability leaves the original command outcome open.
      }
    }
    throw new Error(
      "The test mint could not be verified. Check the original ledger command before provisioning again.",
      { cause: error },
    );
  });
await writeFile(
  path.join(local, "test-issuer-account.json"),
  JSON.stringify({
    userId: issuerUser,
    party: testIssuerParty,
    ledgerUrl: base,
  }),
  { mode: 0o600 },
);
await writeFile(
  path.join(local, "demo.json"),
  JSON.stringify(
    {
      baseUrl: base,
      packageId,
      network: useLocalnet
        ? "Official Docker LocalNet / Canton 3.6.3 / Splice 0.9.4 / separate app-provider and app-user participants"
        : "authenticated local sandbox",
      networkKind: useLocalnet ? "LocalNet" : "Sandbox",
      testIssuerParty,
      faucetMintUpdateId: mint.updateId,
      profiles,
    },
    null,
    2,
  ),
  { mode: 0o600 },
);
console.log(
  "Separate synthetic client/contractor users provisioned with party-specific rights.",
);
console.log(
  "Local passwords: .local/demo-passwords.json (keep private). No real pilot identities enrolled.",
);

console.log(
  "Issued 10000 non-redeemable test units on the named local ledger. This is not money or Canton Coin.",
);

function registerUpgrade(c) {
  c.previousPackageIds = [
    ...new Set([...(c.previousPackageIds || []), c.packageId]),
  ].filter((id) => id && id !== packageId);
  c.packageId = packageId;
}

function findMint(value, commandId) {
  if (!value || typeof value !== "object") return undefined;
  if (
    value.commandId === commandId &&
    value.updateId &&
    Array.isArray(value.events)
  )
    return value;
  for (const child of Object.values(value)) {
    const committed = findMint(child, commandId);
    if (committed) return committed;
  }
}
