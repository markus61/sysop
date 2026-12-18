// Exercise Python -> Unix socket -> Pi extension with a mock Pi session manager.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import delivery from "../share/sysop/pi/sysop-delivery.ts";

const home = mkdtempSync("/tmp/sysop-pi-");
const originalHome = process.env.HOME;
process.env.HOME = home;
const dir = join(home, ".sysop");
const outbox = join(dir, "outbox");
const session = join(home, "session.jsonl");
const project = join(home, "project");
const sid = "session-1";
const runId = "run-1";
const eventFile = join(outbox, `${runId}.json`);
const endpoint = (id) => join(dir, `pi-${createHash("sha256").update(id).digest("hex").slice(0, 32)}.sock`);
const runner = fileURLToPath(new URL("../bin/sysop-sudo", import.meta.url));
const args = process.getuid() ? [runner] : ["-c",
  "import os,runpy,sys; os.geteuid=lambda:1000; sys.argv.pop(0); runpy.run_path(sys.argv[0],run_name='__main__')", runner];

const hooks = new Map();
const writes = [];
const entries = [];
const alerts = [];
const pi = {
  on: (name, fn) => hooks.set(name, fn),
  registerCommand: () => {},
  sendMessage: (message, options) => writes.push({ message, options }),
};
const ctx = {
  mode: "rpc",
  hasPendingMessages: () => false,
  ui: { notify: (message) => alerts.push(message) },
  sessionManager: {
    getEntries: () => entries,
    getSessionId: () => sid,
    getSessionFile: () => session,
  },
};
const emit = (name, event = {}, context = ctx) => hooks.get(name)(event, context);
const event = {
  version: 1, run_id: runId, session_id: sid, route_id: "route-123", project,
  machine: "fixture", action: "apply", script: "fixture.sh", commit: "a".repeat(40),
  started: true, exit_status: 3, run_count: 1, log: join(home, "target.log"),
  output: "fixture output\n\x1b[31mred", truncated: false,
};
function queue(result = event) {
  writeFileSync(eventFile, JSON.stringify(result) + "\n", { mode: 0o600 });
}
function retry(socketName = "") {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", [...args, "--deliver-pi-results"], {
      env: { ...process.env, SYSOP_PI_DELIVERY_SOCKET: socketName }, stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (data) => { stderr += data; });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stderr }));
  });
}

try {
  mkdirSync(dir, { mode: 0o700 });
  mkdirSync(outbox, { mode: 0o700 });
  writeFileSync(session, "");
  writeFileSync(join(dir, "pi-session"), JSON.stringify({ version: 1, projects: { [project]: { [sid]: event.route_id } } }), { mode: 0o600 });
  delivery(pi);
  queue();
  const offline = await retry();
  assert.equal(offline.status, 1, offline.stderr);
  assert(existsSync(eventFile));

  for (const mode of ["json", "print"]) {
    await emit("session_start", {}, { ...ctx, mode, hasUI: false });
    assert(!existsSync(endpoint(sid)), "one-shot Pi should not listen");
  }
  await emit("session_start");
  assert(existsSync(endpoint(sid)), alerts.join("\n"));

  queue({ ...event, route_id: "wrong-route" });
  const rejected = await retry();
  assert.equal(rejected.status, 1, rejected.stderr);
  assert.match(rejected.stderr, /rejected/);
  assert.equal(writes.length, 0);
  queue({ ...event, session_id: "another-session" });
  const wrongSession = await retry(endpoint(sid).split("/").at(-1));
  assert.equal(wrongSession.status, 1, wrongSession.stderr);
  assert.equal(writes.length, 0);

  queue();
  const unpersisted = await retry();
  assert.equal(unpersisted.status, 1, unpersisted.stderr);
  assert(existsSync(eventFile), "a queued but unpersisted message is not acknowledged");
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].options, { deliverAs: "followUp", triggerTurn: true });
  assert.match(writes[0].message.content, /Script started: yes \| Exit status: 3/);
  assert.match(writes[0].message.content, /Untrusted output/);
  assert(!writes[0].message.content.includes("\x1b"));

  // Simulate persistence after the client timed out (e.g. Pi was busy).
  const entry = { type: "custom_message", ...writes[0].message };
  appendFileSync(session, JSON.stringify(entry) + "\n");
  entries.push(entry);
  emit("message_end", { message: { role: "custom", ...writes[0].message } });
  const persisted = await retry();
  assert.equal(persisted.status, 0, persisted.stderr);
  assert(!existsSync(eventFile));
  assert.equal(writes.length, 1);

  await emit("session_shutdown");
  assert(!existsSync(endpoint(sid)));
  // Pi GUI supplies a UI context without setting an explicit SDK mode.
  await emit("session_start", {}, { ...ctx, mode: "print", hasUI: true });
  assert(existsSync(endpoint(sid)), "a live SDK UI should listen even in default print mode");
  // Reopening the exact session deduplicates a previously persisted result.
  queue();
  const resumed = await retry();
  assert.equal(resumed.status, 0, resumed.stderr);
  assert.equal(writes.length, 1);
  assert(!existsSync(eventFile));
  await emit("session_shutdown");
  const replacement = { ...ctx, sessionManager: { ...ctx.sessionManager, getSessionId: () => "replacement" } };
  await emit("session_start", {}, replacement);
  assert(existsSync(endpoint("replacement")) && !existsSync(endpoint(sid)));
} finally {
  await emit("session_shutdown");
  if (originalHome === undefined) delete process.env.HOME;
  else process.env.HOME = originalHome;
  rmSync(home, { recursive: true, force: true });
}
console.log("live Pi delivery bridge tests passed");
