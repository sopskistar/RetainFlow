// Read-only Token Standard discovery on the project's two LocalNet Scan Proxies.
import { createHmac } from "node:crypto";

const validators = [
  ["app-provider", "http://127.0.0.1:23903"],
  ["app-user", "http://127.0.0.1:22903"],
];
const required = [
  "splice-api-token-allocation-v2",
  "splice-api-token-allocation-instruction-v2",
];
const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const jwt = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({
  sub: "ledger-api-user",
  aud: "https://canton.network.global",
  exp: Math.floor(Date.now() / 1000) + 120,
})}`;
const signature = createHmac("sha256", "unsafe")
  .update(jwt)
  .digest("base64url");

async function get(url) {
  try {
    const response = await fetch(url, {
      redirect: "error",
      headers: { Authorization: `Bearer ${jwt}.${signature}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return { status: response.status };
    try {
      return { status: response.status, data: await response.json() };
    } catch {
      return { status: response.status };
    }
  } catch (error) {
    return { status: null, error: error.cause?.code || error.name };
  }
}

async function discover([participant, validator]) {
  const registry =
    validator + "/api/validator/v0/scan-proxy/registry/metadata/v1";
  const [ready, info, firstPage] = await Promise.all([
    get(validator + "/api/validator/readyz"),
    get(registry + "/info"),
    get(registry + "/instruments"),
  ]);
  const instruments = [];
  const visited = new Set();
  let page = firstPage;
  while (Array.isArray(page.data?.instruments)) {
    instruments.push(...page.data.instruments);
    const token = page.data.nextPageToken;
    if (!token || visited.has(token)) break;
    visited.add(token);
    page = await get(
      registry + "/instruments?" + new URLSearchParams({ pageToken: token }),
    );
  }
  return {
    participant,
    registry,
    validatorReadinessStatus: ready.status,
    metadataStatus: info.status,
    instrumentsStatus: firstPage.status,
    ...(info.error ? { error: info.error } : {}),
    adminId: info.data?.adminId ?? null,
    registryApis: info.data?.supportedApis ?? null,
    inventoryComplete:
      Array.isArray(page.data?.instruments) && !page.data.nextPageToken,
    instruments: instruments.map(({ id, symbol, supportedApis, paused }) => ({
      id,
      symbol,
      supportedApis,
      paused: paused ?? null,
      advertisesV2Allocation:
        paused !== true &&
        required.every((api) => Number(supportedApis?.[api]) >= 1),
    })),
  };
}

const results = await Promise.all(validators.map(discover));
console.log(
  JSON.stringify(
    {
      environment: "RetainFlow Docker LocalNet",
      checkedAt: new Date().toISOString(),
      transactionCount: 0,
      results,
    },
    null,
    2,
  ),
);
if (
  results.some(
    (result) =>
      result.validatorReadinessStatus !== 200 ||
      !result.adminId ||
      !result.inventoryComplete ||
      !result.instruments.some(
        (instrument) => instrument.advertisesV2Allocation,
      ),
  )
)
  process.exitCode = 1;
