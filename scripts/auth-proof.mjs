import { readFile, writeFile } from "node:fs/promises";
const config = JSON.parse(await readFile(".local/demo.json", "utf8"));
const { client, contractor } = config.profiles;
const records = [];
async function call(label, token, path, body, expected) {
  const r = await fetch(config.baseUrl + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const raw = await r.text();
  let result;
  try {
    result = JSON.parse(raw);
  } catch {
    result = raw;
  }
  records.push({
    label,
    path,
    request: body,
    status: r.status,
    response: result,
  });
  await writeFile(
    "docs/PROOF/authenticated-boundaries.json",
    JSON.stringify(
      {
        environment: "Canton 3.6.3 authenticated single-participant sandbox",
        records,
      },
      null,
      2,
    ) + "\n",
  );
  if (r.status !== expected)
    throw new Error(`${label}: expected ${expected}, got ${r.status}`);
  console.log(`${label}: HTTP ${r.status}`);
  return result;
}
await call(
  "Unauthenticated requests denied",
  null,
  "/v2/state/ledger-end",
  null,
  401,
);
const end = await call(
  "Client token can read ledger end",
  client.token,
  "/v2/state/ledger-end",
  null,
  200,
);
const rights = await call(
  "Client rights are party-specific",
  client.token,
  `/v2/users/${client.userId}/rights`,
  null,
  200,
);
if (
  JSON.stringify(rights).includes(contractor.party) ||
  JSON.stringify(rights).includes("ParticipantAdmin")
)
  throw new Error("Client has excessive rights");
await call(
  "Client cannot request worker-private contracts",
  client.token,
  "/v2/state/active-contracts",
  {
    activeAtOffset: end.offset,
    eventFormat: { filtersByParty: { [contractor.party]: {} }, verbose: true },
  },
  403,
);
await call(
  "Client token cannot submit as worker",
  client.token,
  "/v2/commands/submit-and-wait-for-transaction",
  {
    commands: {
      commandId: crypto.randomUUID(),
      userId: client.userId,
      actAs: [contractor.party],
      commands: [
        {
          ExerciseCommand: {
            templateId: `${config.packageId}:RetainFlow.Agreement:Proposal`,
            contractId: "00" + "0".repeat(136),
            choice: "Accept",
            choiceArgument: {},
          },
        },
      ],
    },
  },
  403,
);
