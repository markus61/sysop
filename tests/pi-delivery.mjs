// Exercise Python -> Unix socket -> Pi extension with a mock Pi session manager.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import delivery from "../share/sysop/pi/sysop-delivery.ts";

const home = mkdtempSync("/tmp/sysop-pi-");
const originalEnv = { ...process.env };
process.env.HOME = home;
delete process.env.SYSOP_PI_SSH_TARGET;
delete process.env.SYSOP_PI_SSH_REMOTE_HOME;
const dir = join(home, ".sysop");
const outbox = join(dir, "outbox");
const session = join(home, "session.jsonl");
const project = join(home, "project");
const sid = "session-1";
const runId = "run-1";
const eventFile = join(outbox, `${runId}.json`);
const key = (id) => createHash("sha256").update(id).digest("hex").slice(0, 32);
const endpoint = (id) => join(dir, `pi-${key(id)}.sock`);
const runner = fileURLToPath(new URL("../bin/sysop-sudo", import.meta.url));
const args = process.getuid() ? [runner] : ["-c",
  "import os,runpy,sys; os.geteuid=lambda:1000; sys.argv.pop(0); runpy.run_path(sys.argv[0],run_name='__main__')", runner];

const hooks = new Map();
const writes = [];
const entries = [];
const alerts = [];
const commands = new Map();
const pi = {
  on: (name, fn) => hooks.set(name, fn),
  registerCommand: (name, command) => commands.set(name, command),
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
function retry(socketName = "", targetHome = home) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", [...args, "--deliver-pi-results"], {
      env: { ...process.env, HOME: targetHome, SYSOP_PI_DELIVERY_SOCKET: socketName }, stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (data) => { stderr += data; });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stderr }));
  });
}

const secondHooks = new Map();
const secondEntries = [];
const secondCommands = new Map();
const secondSession = join(home, "second.jsonl");
const second = { ...ctx, sessionManager: {
  getSessionId: () => "session-2", getSessionFile: () => secondSession, getEntries: () => secondEntries,
} };

function persist(file, list, message) {
  const entry = { type: "custom_message", ...message };
  appendFileSync(file, JSON.stringify(entry) + "\n");
  list.push(entry);
}

async function waitForStatus(expected, command = commands, context = ctx) {
  const deadline = Date.now() + 5000;
  do {
    await command.get("sysop-delivery").handler("", context);
    if (expected.every((text) => alerts.at(-1).includes(text))) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  } while (Date.now() < deadline);
  assert.fail(alerts.at(-1));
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
  await emit("session_shutdown");

  const sshCalls = join(home, "ssh-calls");
  const fake = fileURLToPath(new URL("./fake-delivery-ssh.mjs", import.meta.url));
  writeFileSync(join(home, "ssh"), `#!/bin/sh\nexec "$SYSOP_TEST_NODE" "$SYSOP_TEST_SSH" "$@"\n`, { mode: 0o700 });
  process.env.SYSOP_TEST_NODE = process.execPath;
  process.env.SYSOP_TEST_SSH = fake;
  process.env.PATH = `${home}:${originalEnv.PATH}`;
  const aHome = join(home, "remote-a");
  const bHome = join(home, "remote-b");
  const secondId = second.sessionManager.getSessionId();
  const record = (targetHome, id = sid) => join(targetHome, ".sysop", `pi-endpoint-${key(id)}`);
  const remoteQueue = (targetHome, fields) => {
    const box = join(targetHome, ".sysop", "outbox");
    mkdirSync(box, { mode: 0o700, recursive: true });
    writeFileSync(join(box, `${runId}.json`), JSON.stringify({ ...event, ...fields }) + "\n", { mode: 0o600 });
  };
  mkdirSync(aHome);
  mkdirSync(bHome);
  writeFileSync(secondSession, "");
  writeFileSync(join(dir, "pi-session"), JSON.stringify({ version: 1,
    projects: { [project]: { [sid]: event.route_id } },
    remotes: {
      "remote-a": { [project]: { [sid]: "route-a", [secondId]: "route-second" } },
      "remote-b": { [project]: { [sid]: "route-b" } },
      offline: { [project]: { [sid]: "route-offline" } },
    },
  }));
  delivery({
    on: (name, fn) => secondHooks.set(name, fn),
    registerCommand: (name, command) => secondCommands.set(name, command),
    sendMessage: (message) => persist(secondSession, secondEntries, message),
  });

  await emit("session_start", {}, { ...ctx, mode: "json", hasUI: false });
  assert(!existsSync(sshCalls), "one-shot Pi should not start SSH");
  await Promise.all([emit("session_start"), secondHooks.get("session_start")({}, second)]);
  await waitForStatus(["SSH forward to remote-a: ready", "SSH forward to remote-b: ready", "fixture: host unavailable"]);
  await waitForStatus(["SSH forward to remote-a: ready"], secondCommands, second);
  assert(!alerts.at(-1).includes("remote-b"), "only start forwards for the active session");
  assert(existsSync(endpoint(sid)), "failed SSH leaves local delivery available");
  const calls = readFileSync(sshCalls, "utf8").trim().split("\n").map((line) => JSON.parse(line));
  assert.equal(calls.filter((argv) => argv.includes("-R")).length, 3);
  for (const argv of calls) {
    assert(argv.includes("BatchMode=yes") && argv.includes("StrictHostKeyChecking=yes"));
    assert(argv.includes("ExitOnForwardFailure=yes") && argv.includes("-T"));
  }
  assert.equal(statSync(record(aHome)).mode & 0o777, 0o600);
  const firstForward = readFileSync(record(aHome), "utf8");
  assert.notEqual(readFileSync(record(aHome, secondId), "utf8"), firstForward);

  remoteQueue(aHome, { route_id: "route-b", machine: "remote-b" });
  assert.match((await retry("", aHome)).stderr, /rejected/, "a reported hostname cannot select another route");
  remoteQueue(aHome, { route_id: event.route_id });
  assert.match((await retry("", aHome)).stderr, /rejected/, "remote delivery must not use local routes");
  remoteQueue(aHome, { route_id: "route-a" });
  chmodSync(record(aHome), 0o644);
  assert.match((await retry("", aHome)).stderr, /unsafe Pi endpoint record/);
  chmodSync(record(aHome), 0o600);
  assert.equal((await retry("", aHome)).status, 1, "not acknowledged before Pi persistence");
  assert.match(writes.at(-1).message.content, /SSH destination: "remote-a"/);
  persist(session, entries, writes.at(-1).message);
  assert.equal((await retry("", aHome)).status, 0);
  remoteQueue(bHome, { route_id: "route-b" });
  assert.equal((await retry("", bHome)).status, 1);
  assert.match(writes.at(-1).message.content, /SSH destination: "remote-b"/, "same run identity on independent remotes");
  persist(session, entries, writes.at(-1).message);
  assert.equal((await retry("", bHome)).status, 0);
  remoteQueue(aHome, { session_id: secondId, route_id: "route-second" });
  assert.equal((await retry("", aHome)).status, 0);
  assert.equal(secondEntries.length, 1);

  await emit("session_shutdown");
  assert(!existsSync(record(aHome)) && !existsSync(record(bHome)));
  assert(!existsSync(join(aHome, ".sysop", firstForward.trim())), "closed forward removes the old socket");
  assert(existsSync(record(aHome, secondId)), "another session's endpoint is unaffected");
  remoteQueue(aHome, { route_id: "route-a" });
  assert.equal((await retry("", aHome)).status, 1, "offline result cannot be delivered");
  assert(existsSync(join(aHome, ".sysop", "outbox", `${runId}.json`)));
  await emit("session_start");
  await waitForStatus(["SSH forward to remote-a: ready", "SSH forward to remote-b: ready"]);
  assert.notEqual(readFileSync(record(aHome), "utf8"), firstForward);
  assert.equal((await retry("", aHome)).status, 0, "resumed session delivers without a new export");
} finally {
  await Promise.all([emit("session_shutdown"), secondHooks.get("session_shutdown")?.()]);
  for (const key of ["HOME", "PATH", "SYSOP_PI_SSH_TARGET", "SYSOP_PI_SSH_REMOTE_HOME", "SYSOP_TEST_NODE", "SYSOP_TEST_SSH"]) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  rmSync(home, { recursive: true, force: true });
}
console.log("live Pi delivery bridge tests passed");
