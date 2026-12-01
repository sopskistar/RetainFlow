// Local development issuer only. Never bundle this file or its key into the app.
import { readFile, writeFile, rename } from "node:fs/promises";
import { createHmac } from "node:crypto";
import path from "node:path";
const folder = path.resolve(
  process.env.RETAINFLOW_LOCAL_DIR ||
    path.join(import.meta.dirname, "../.local"),
);
async function refresh() {
  const target = path.join(folder, "demo.json"),
    c = JSON.parse(await readFile(target, "utf8"));
  const secret =
    c.networkKind === "LocalNet"
      ? "unsafe"
      : JSON.parse(
          await readFile(path.join(folder, "sandbox-secrets.json"), "utf8"),
        ).ledgerSecret;
  for (const profile of Object.values(c.profiles)) {
    const h = Buffer.from(
      JSON.stringify({ alg: "HS256", typ: "JWT" }),
    ).toString("base64url");
    const p = Buffer.from(
      JSON.stringify({
        sub: profile.userId,
        aud:
          c.networkKind === "LocalNet"
            ? "https://canton.network.global"
            : "retainflow-local",
        exp: Math.floor(Date.now() / 1000) + 240,
      }),
    ).toString("base64url");
    profile.token = `${h}.${p}.${createHmac("sha256", secret)
      .update(`${h}.${p}`)
      .digest("base64url")}`;
  }
  const temporary = path.join(folder, "demo-refresh.json");
  await writeFile(temporary, JSON.stringify(c, null, 2), { mode: 0o600 });
  await rename(temporary, target);
}
await refresh();
console.log(
  "Local development issuer active: party-bound tokens refreshed every minute, four-minute expiry. No credentials printed.",
);
setInterval(
  () =>
    refresh().catch(() =>
      console.error(
        "Local issuer could not refresh tokens; check local configuration.",
      ),
    ),
  60000,
);
