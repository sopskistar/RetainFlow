import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { DatabaseSync, backup } from "node:sqlite";
import { boundedBytes } from "../lib/request.mjs";
const folder = mkdtempSync(path.join(tmpdir(), "retainflow-state-test-"));
process.env.RETAINFLOW_LOCAL_DIR = path.join(folder, "local");
process.env.RETAINFLOW_STATE_DB = path.join(folder, "state.sqlite");
const store = await import("../lib/storage.mjs");
const profile = { userId: "synthetic-client", party: "synthetic-client-party" };
function child(expression) {
  const childEnv = { ...process.env };
  delete childEnv.NODE_TEST_CONTEXT;
  const output = path.join(folder, "child-" + Math.random() + ".json");
  const script = `import * as s from './lib/storage.mjs';import {writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(output)},JSON.stringify(${expression}));`;
  const p = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: process.cwd(),
    env: childEnv,
    encoding: "utf8",
  });
  assert.equal(p.status, 0, p.stderr);
  assert(
    existsSync(output),
    "Child process must write an independently readable result",
  );
  return JSON.parse(readFileSync(output, "utf8"));
}

test("checksummed migrations applied and private database permissions", () => {
  assert.equal(
    store
      .database()
      .prepare("SELECT count(*) AS n FROM schema_migrations")
      .get().n,
    2,
  );
  assert.equal(statSync(process.env.RETAINFLOW_STATE_DB).mode & 0o777, 0o600);
});
test("opaque session survives another server process without storing bearer token", () => {
  store.addSession("synthetic-cookie", "client", profile, Date.now() + 60000);
  assert.equal(child("s.session('synthetic-cookie').party"), profile.party);
  assert.equal(
    store.database().prepare("SELECT id_hash FROM sessions").get().id_hash,
    store.hash("synthetic-cookie"),
  );
});
test("session identity tampering is rejected", () => {
  store.addSession("tampered-cookie", "client", profile, Date.now() + 60000);
  store
    .database()
    .prepare("UPDATE sessions SET party=? WHERE id_hash=?")
    .run("outsider", store.hash("tampered-cookie"));
  assert.equal(store.session("tampered-cookie"), null);
});
test("expired and explicitly logged-out sessions are rejected", () => {
  store.addSession("expired", "client", profile, Date.now() - 1);
  assert.equal(store.session("expired"), null);
  store.removeSession("synthetic-cookie");
  assert.equal(store.session("synthetic-cookie"), null);
});
test("private evidence bytes and role visibility persist together", () => {
  const bytes = Buffer.from("synthetic evidence"),
    digest = createHash("sha256").update(bytes).digest("hex");
  store.putEvidence(
    "file-1",
    "contract-1",
    "client-party",
    "worker-party",
    "worker-party",
    digest,
    "text/plain",
    bytes,
  );
  assert.equal(store.evidence("file-1", "outsider"), undefined);
  assert.equal(store.evidence("guessed-file", "client-party"), undefined);
  assert.equal(
    Buffer.from(
      store.evidence("file-1", "client-party", true).content,
    ).toString(),
    bytes.toString(),
  );
  assert.equal(store.evidence("file-1", "worker-party").sha256, digest);
});
test("command result persists across server process restart", () => {
  store.prepareOperation(
    "command-1",
    "digest-1",
    { commandId: "synthetic-command" },
    profile.party,
  );
  store.setCommand(
    "command-1",
    { commands: { commandId: "synthetic-command" } },
    "1",
  );
  store.finishOperation("command-1", {
    updateId: "synthetic-update",
    offset: "2",
    events: [],
  });
  assert.equal(
    child("s.operation('command-1').result.updateId"),
    "synthetic-update",
  );
});
test("a repeated key cannot replace its original request digest", () => {
  assert.equal(
    store.prepareOperation("command-1", "changed-digest", {}, profile.party)
      .digest,
    "digest-1",
  );
});
test("a concurrent process cannot acquire an active command lease", () => {
  store.prepareOperation("leased", "lease-digest", {}, profile.party);
  assert.equal(store.claimOperation("leased"), true);
  assert.equal(child("s.claimOperation('leased')"), false);
  store.releaseLease("leased");
});
test("altered cached transaction results are rejected", () => {
  store
    .database()
    .prepare("UPDATE command_journal SET result_json=? WHERE operation_key=?")
    .run('{"updateId":"forged"}', "command-1");
  assert.throws(() => store.operation("command-1"), /integrity failure/);
});
test("altered persisted command envelopes are rejected", () => {
  store.prepareOperation("tampered-command", "digest-2", {}, profile.party);
  store.setCommand(
    "tampered-command",
    { commands: { commandId: "intended" } },
    "3",
  );
  store
    .database()
    .prepare("UPDATE command_journal SET command_json=? WHERE operation_key=?")
    .run('{"commands":{"commandId":"altered"}}', "tampered-command");
  assert.throws(() => store.operation("tampered-command"), /integrity failure/);
});
test("operational audit chain detects and recovers from test-only tampering", () => {
  assert.equal(store.verifyAudit(), true);
  const row = store
    .database()
    .prepare("SELECT * FROM operational_audit LIMIT 1")
    .get();
  store
    .database()
    .prepare("UPDATE operational_audit SET payload_json=? WHERE id=?")
    .run("{}", row.id);
  assert.equal(store.verifyAudit(), false);
  store
    .database()
    .prepare("UPDATE operational_audit SET payload_json=? WHERE id=?")
    .run(row.payload_json, row.id);
  assert.equal(store.verifyAudit(), true);
});
test("chunked bodies without Content-Length cannot exceed the byte cap", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array(32));
      c.enqueue(new Uint8Array(100));
    },
    cancel() {
      cancelled = true;
    },
  });
  const request = new Request("http://localhost/", {
    method: "POST",
    body: stream,
    duplex: "half",
  });
  await assert.rejects(boundedBytes(request, 64), (e) => e.status === 413);
  assert.equal(cancelled, true);
});
test("an exact-limit request preserves original bytes", async () => {
  const request = new Request("http://localhost/", {
    method: "POST",
    body: "paint",
  });
  assert.equal((await boundedBytes(request, 5)).toString(), "paint");
});
test("SQLite backup includes durable WAL data and passes integrity check", async () => {
  const target = path.join(folder, "backup.sqlite");
  await backup(store.database(), target);
  const copy = new DatabaseSync(target, { readOnly: true });
  assert.equal(
    copy.prepare("PRAGMA integrity_check").get().integrity_check,
    "ok",
  );
  assert.equal(copy.prepare("SELECT count(*) AS n FROM evidence").get().n, 1);
  copy.close();
});
after(() => store.database().close());
