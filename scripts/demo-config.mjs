import { randomBytes, createHmac, scryptSync } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const local = path.join(root, ".local");
await mkdir(local, { recursive: true });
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
const base = "http://127.0.0.1:17575";
function jwt(sub) {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url",
  );
  const p = Buffer.from(
    JSON.stringify({
      sub,
      aud: "retainflow-local",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 240,
    }),
  ).toString("base64url");
  return `${h}.${p}.${createHmac("sha256", secrets.ledgerSecret).update(`${h}.${p}`).digest("base64url")}`;
}
async function api(
  endpoint,
  body,
  token = jwt("retainflow-bootstrap"),
  binary = false,
) {
  const r = await fetch(base + endpoint, {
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
const dar = path.join(root, "contracts/.daml/dist/retainflow-0.4.0.dar");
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
  throw new Error("Build contracts 0.4.0 before provisioning.");
const packageId = result.stdout.trim();
await api("/v2/packages", await readFile(dar), undefined, true);
if (process.argv[2] === "deploy") {
  const file = path.join(local, "demo.json"),
    c = JSON.parse(await readFile(file, "utf8"));
  c.packageId = packageId;
  await writeFile(file, JSON.stringify(c, null, 2), { mode: 0o600 });
  console.log(
    "Updated contract package; existing parties and accounts preserved.",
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
  try {
    await api("/v2/users", { user: { id: userId }, rights: [] });
  } catch (e) {
    if (!String(e).includes("ALREADY_EXISTS")) throw e;
  }
  const allocated = await api("/v2/parties", {
    partyIdHint: `rf-app-${role}-${randomBytes(4).toString("hex")}`,
    userId,
  });
  const salt = randomBytes(16).toString("hex");
  profiles[role] = {
    party: allocated.partyDetails.party,
    userId,
    alias,
    salt,
    passwordHash: scryptSync(credentials[role], salt, 32).toString("hex"),
    token: jwt(userId),
  };
}
await writeFile(
  path.join(local, "demo.json"),
  JSON.stringify(
    {
      baseUrl: base,
      packageId,
      network: "authenticated local sandbox",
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
