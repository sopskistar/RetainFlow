// Private durable local state. Ledger contracts remain authoritative for money.
import { DatabaseSync } from "node:sqlite";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  chmodSync,
  existsSync,
  readdirSync,
  linkSync,
  unlinkSync,
} from "node:fs";
import path from "node:path";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
const folder = path.resolve(
  process.env.RETAINFLOW_LOCAL_DIR || ".local",
  "state",
);
mkdirSync(folder, { recursive: true, mode: 0o700 });
chmodSync(folder, 0o700);
const file =
  process.env.RETAINFLOW_STATE_DB || path.join(folder, "retainflow.sqlite");
const db = new DatabaseSync(file);
chmodSync(file, 0o600);
db.exec(
  "PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, digest TEXT NOT NULL, applied INTEGER NOT NULL)",
);
for (const name of readdirSync(path.join(process.cwd(), "migrations"))
  .filter((n) => /^\d+.*\.sql$/.test(n))
  .sort()) {
  const version = Number(name.split("-")[0]),
    migration = readFileSync(
      path.join(process.cwd(), "migrations", name),
      "utf8",
    ),
    digest = createHash("sha256").update(migration).digest("hex");
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db
      .prepare("SELECT digest FROM schema_migrations WHERE version=?")
      .get(version);
    if (existing && existing.digest !== digest)
      throw new Error("Applied migration checksum mismatch");
    if (!existing) {
      db.exec(migration);
      db.prepare("INSERT INTO schema_migrations VALUES(?,?,?)").run(
        version,
        digest,
        Date.now(),
      );
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
const keyFile = path.join(folder, "audit-key");
if (!existsSync(keyFile)) {
  const candidate = keyFile + "." + randomUUID();
  writeFileSync(candidate, randomBytes(32), { mode: 0o600, flag: "wx" });
  try {
    linkSync(candidate, keyFile);
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  } finally {
    unlinkSync(candidate);
  }
}
const auditKey = readFileSync(keyFile);
export const leaseOwner = randomUUID();
function seal(domain, value) {
  return createHmac("sha256", auditKey)
    .update(domain + "|" + value)
    .digest("hex");
}
export function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(value[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
export function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}
export function audit(event) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const last = db
      .prepare(
        "SELECT entry_hash FROM operational_audit ORDER BY id DESC LIMIT 1",
      )
      .get();
    const previous = last?.entry_hash || "GENESIS",
      created = Date.now(),
      payload = canonical(event);
    const digest = createHmac("sha256", auditKey)
      .update(previous + "\n" + created + "\n" + payload)
      .digest("hex");
    db.prepare(
      "INSERT INTO operational_audit(payload_json,previous_hash,entry_hash,created) VALUES(?,?,?,?)",
    ).run(payload, previous, digest, created);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function verifyAudit() {
  let previous = "GENESIS";
  for (const e of db
    .prepare("SELECT * FROM operational_audit ORDER BY id")
    .all()) {
    if (
      e.previous_hash !== previous ||
      e.entry_hash !==
        createHmac("sha256", auditKey)
          .update(previous + "\n" + e.created + "\n" + e.payload_json)
          .digest("hex")
    )
      return false;
    previous = e.entry_hash;
  }
  return true;
}
export function addSession(id, role, profile, expires) {
  db.prepare("INSERT INTO sessions VALUES(?,?,?,?,?,?,?)").run(
    hash(id),
    role,
    profile.userId,
    profile.party,
    expires,
    Date.now(),
    seal(
      "session",
      canonical([hash(id), role, profile.userId, profile.party, expires]),
    ),
  );
}
export function session(id) {
  const row = db
    .prepare("SELECT * FROM sessions WHERE id_hash=? AND expires>?")
    .get(hash(id), Date.now());
  return row &&
    row.signature ===
      seal(
        "session",
        canonical([row.id_hash, row.role, row.user_id, row.party, row.expires]),
      )
    ? row
    : null;
}
export function removeSession(id) {
  db.prepare("DELETE FROM sessions WHERE id_hash=?").run(hash(id));
}
export function loginAllowed() {
  db.prepare("DELETE FROM login_attempts WHERE at<?").run(Date.now() - 60000);
  if (db.prepare("SELECT count(*) AS n FROM login_attempts").get().n >= 20)
    return false;
  db.prepare("INSERT INTO login_attempts VALUES(?)").run(Date.now());
  return true;
}
/** @returns {any} */
export function operation(key) {
  const row = db
    .prepare("SELECT * FROM command_journal WHERE operation_key=?")
    .get(key);
  if (!row) return null;
  if (
    row.command_json &&
    row.command_mac !==
      seal(
        "command",
        canonical([key, row.digest, row.begin_offset, row.command_json]),
      )
  )
    throw new Error("Command journal integrity failure");
  if (
    row.result_json &&
    row.result_mac !==
      seal("result", canonical([key, row.digest, row.result_json]))
  )
    throw new Error("Result journal integrity failure");
  return {
    ...row,
    intent: JSON.parse(row.intent_json),
    command: row.command_json ? JSON.parse(row.command_json) : null,
    result: row.result_json ? JSON.parse(row.result_json) : null,
    error: row.error_json ? JSON.parse(row.error_json) : null,
  };
}
/** @returns {any} */
export function prepareOperation(key, digest, intent, party = "") {
  const now = Date.now();
  db.prepare(
    "INSERT OR IGNORE INTO command_journal(operation_key,digest,intent_json,status,created,updated,actor_party) VALUES(?,?,?,?,?,?,?)",
  ).run(key, digest, canonical(intent), "PREPARED", now, now, party);
  return operation(key);
}
export function recentCommandCount(party) {
  return Number(
    db
      .prepare(
        "SELECT count(*) AS n FROM command_journal WHERE actor_party=? AND created>?",
      )
      .get(party, Date.now() - 60000).n,
  );
}
export function claimOperation(key) {
  return (
    db
      .prepare(
        "UPDATE command_journal SET lease_owner=?,lease_until=? WHERE operation_key=? AND (lease_until<? OR lease_owner=?)",
      )
      .run(leaseOwner, Date.now() + 120000, key, Date.now(), leaseOwner)
      .changes === 1
  );
}
export function setCommand(key, command, begin) {
  const row = operation(key),
    text = JSON.stringify(command),
    mac = seal("command", canonical([key, row.digest, String(begin), text]));
  db.prepare(
    "UPDATE command_journal SET command_json=?,command_mac=?,begin_offset=?,status=?,submitted_at=CASE WHEN submitted_at=0 THEN ? ELSE submitted_at END,updated=? WHERE operation_key=?",
  ).run(text, mac, String(begin), "SUBMITTED", Date.now(), Date.now(), key);
}
export function finishOperation(key, result) {
  const row = operation(key),
    text = JSON.stringify(result),
    mac = seal("result", canonical([key, row.digest, text]));
  db.prepare(
    "UPDATE command_journal SET status=?,result_json=?,result_mac=?,error_json=NULL,updated=?,lease_until=0 WHERE operation_key=?",
  ).run("COMMITTED", text, mac, Date.now(), key);
  audit({
    event: "ledger-committed",
    operation: key,
    updateId: result.updateId,
    offset: result.offset,
  });
}
export function failOperation(key, error, uncertain) {
  db.prepare(
    "UPDATE command_journal SET status=?,error_json=?,updated=?,lease_until=0 WHERE operation_key=?",
  ).run(
    uncertain ? "UNKNOWN" : "REJECTED",
    JSON.stringify({
      status: error.status || 503,
      message: error.message,
      code: error.code || "OUTCOME_UNKNOWN",
    }),
    Date.now(),
    key,
  );
  audit({
    event: uncertain ? "ledger-outcome-unknown" : "ledger-rejected",
    operation: key,
    code: error.code || "REQUEST_FAILED",
  });
}
export function releaseLease(key) {
  db.prepare(
    "UPDATE command_journal SET lease_until=0 WHERE operation_key=? AND lease_owner=?",
  ).run(key, leaseOwner);
}
export function putEvidence(
  id,
  cid,
  client,
  contractor,
  uploader,
  digest,
  mime,
  bytes,
) {
  db.prepare("INSERT INTO evidence VALUES(?,?,?,?,?,?,?,?,?)").run(
    id,
    cid,
    client,
    contractor,
    uploader,
    digest,
    mime,
    bytes,
    Date.now(),
  );
}
export function evidence(id, party, includeBytes = false) {
  return db
    .prepare(
      "SELECT id,contract_id,client_party,contractor_party,uploader_party,sha256,mime,created" +
        (includeBytes ? ",content" : "") +
        " FROM evidence WHERE id=? AND (client_party=? OR contractor_party=?)",
    )
    .get(id, party, party);
}
export function database() {
  return db;
}
