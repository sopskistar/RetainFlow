// Local development issuer only. Never bundle this file or its key into the app.
import { readFile, writeFile, rename } from "node:fs/promises";
import { createHmac } from "node:crypto";
const folder = new URL("../.local/", import.meta.url);
async function refresh() {
  const { ledgerSecret } = JSON.parse(
    await readFile(new URL("sandbox-secrets.json", folder), "utf8"),
  );
  const target = new URL("demo.json", folder),
    c = JSON.parse(await readFile(target, "utf8"));
  for (const profile of Object.values(c.profiles)) {
    const h = Buffer.from(
      JSON.stringify({ alg: "HS256", typ: "JWT" }),
    ).toString("base64url");
    const p = Buffer.from(
      JSON.stringify({
        sub: profile.userId,
        aud: "retainflow-local",
        exp: Math.floor(Date.now() / 1000) + 240,
      }),
    ).toString("base64url");
    profile.token = `${h}.${p}.${createHmac("sha256", ledgerSecret).update(`${h}.${p}`).digest("base64url")}`;
  }
  const temporary = new URL("demo-refresh.json", folder);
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
