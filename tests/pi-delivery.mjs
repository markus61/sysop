// Exercise the Pi extension with the real sysop-results and a mock Pi session.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import delivery from "../share/sysop-agent/pi/sysop-delivery.ts";

const home = mkdtempSync("/tmp/sysop-pi-");
const originalEnv = { ...process.env };
const outbox = join(home, ".sysop", "outbox");
const bin = join(home, "bin");
process.env.HOME = home;
process.env.PATH = `${bin}:${fileURLToPath(new URL("../bin", import.meta.url))}:${originalEnv.PATH}`;

const base = {
  version: 2, session_id: "session-1", project: "/srv/project", machine: "fixture", action: "apply",
  script: "fixture.sh", commit: "a".repeat(40), started: true, exit_status: 3, run_count: 1,
  log: "/srv/target.log", output: "fixture output\n\x1b[31mred", truncated: false,
};
const file = (run) => join(outbox, `${run}.json`);
function queue(run, fields = {}, box = outbox) {
  const file = (name) => join(box, `${name}.json`);
  writeFileSync(`${file(run)}.tmp`, JSON.stringify({ ...base, run_id: run, ...fields }) + "\n", { mode: 0o600 });
  spawnSync("mv", [`${file(run)}.tmp`, file(run)]);
}
async function until(condition, what) {
  const deadline = Date.now() + 10000;
  while (!condition()) {
    if (Date.now() > deadline) assert.fail(`timed out: ${what}; ${JSON.stringify(live.map((w) => w.alerts))}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
const pause = () => new Promise((resolve) => setTimeout(resolve, 1300));
const live = [];

// One Pi window. persist: whether Pi writes messages to the session at once.
function pi(id = "session-1", persist = true, cwd = home) {
  const hooks = new Map();
  const commands = new Map();
  const window = { hooks, writes: [], alerts: [], entries: [], persist, session: join(home, `${id}.jsonl`) };
  window.save = (message) => {
    const entry = { type: "custom_message", ...message };
    appendFileSync(window.session, JSON.stringify(entry) + "\n");
    window.entries.push(entry);
  };
  window.ctx = {
    cwd, mode: "rpc", hasUI: true, hasPendingMessages: () => false,
    ui: { notify: (message) => window.alerts.push(message) },
    sessionManager: {
      getEntries: () => window.entries, getSessionId: () => id, getSessionFile: () => window.session,
    },
  };
  window.emit = (name, event = {}, ctx = window.ctx) => hooks.get(name)(event, ctx);
  window.command = async () => {
    await commands.get("sysop-delivery").handler("", window.ctx);
    return window.alerts.at(-1);
  };
  window.listening = async () => {
    const deadline = Date.now() + 10000;
    while (!(await window.command()).includes("listening for")) {
      assert(Date.now() < deadline, window.alerts.at(-1));
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };
  delivery({
    on: (name, fn) => hooks.set(name, fn),
    registerCommand: (name, command) => commands.set(name, command),
    sendMessage: (message, options) => {
      window.writes.push({ message, options });
      if (window.persist) window.save(message);
    },
  });
  live.push(window);
  return window;
}

try {
  mkdirSync(outbox, { recursive: true, mode: 0o700 });
  mkdirSync(bin);
  chmodSync(join(home, ".sysop"), 0o700);

  // Waiting results arrive when the session opens, only for that session.
  queue("run-1");
  queue("run-other", { session_id: "session-9" });
  const first = pi();
  await first.emit("session_start", {}, { ...first.ctx, mode: "json" });
  await first.emit("session_start", {}, { ...first.ctx, mode: "print", hasUI: false });
  assert.match(await first.command(), /no live UI/, "one-shot Pi does not follow");
  // Pi GUI supplies a UI without setting an explicit SDK mode.
  await first.emit("session_start", {}, { ...first.ctx, mode: "print" });
  await until(() => !existsSync(file("run-1")), "waiting result");
  assert.equal(first.writes.length, 1);
  assert.deepEqual(first.writes[0].options, { deliverAs: "followUp", triggerTurn: true });
  const { content } = first.writes[0].message;
  assert.match(content, /Script started: yes \| Exit status: 3/);
  assert.match(content, /Untrusted output/);
  assert(!content.includes("\x1b"));
  assert(existsSync(file("run-other")));

  // A repeated transfer is acknowledged but not shown twice. Changed content
  // under a delivered run ID is refused.
  queue("run-1b");
  await until(() => !existsSync(file("run-1b")), "live result");
  await first.emit("session_shutdown");
  queue("run-1");
  await first.emit("session_start");
  await until(() => !existsSync(file("run-1")), "duplicate acknowledged");
  assert.equal(first.writes.length, 2);
  queue("run-bad", { exit_status: -1 });
  await until(() => first.alerts.some((text) => text.includes("invalid result")), "invalid result refused");
  assert(existsSync(file("run-bad")));
  rmSync(file("run-bad"));

  // Not saved by Pi yet: keep it. Saved later: acknowledge then.
  first.persist = false;
  queue("run-2");
  await until(() => first.writes.length === 3, "unsaved result");
  await pause();
  assert(existsSync(file("run-2")), "an unsaved result must stay queued");
  first.save(first.writes[2].message);
  first.emit("message_end", { message: { role: "custom" } });
  await until(() => !existsSync(file("run-2")), "late save");

  // Discarded from Pi's queue: do not restart the agent, offer the command.
  queue("run-3");
  await until(() => first.writes.length === 4, "discarded result");
  first.emit("agent_settled");
  assert.match(first.alerts.at(-1), /Use \/sysop-delivery/);
  await pause();
  assert.equal(first.writes.length, 4);
  first.persist = true;
  await first.command();
  await until(() => !existsSync(file("run-3")), "discarded result added");
  assert.equal(first.writes.length, 5);

  // The same session in a second window gets nothing twice, and takes over.
  const second = pi();
  second.entries = first.entries;
  await second.emit("session_start");
  await pause();
  assert.match(await second.command(), /open in another Pi/);
  queue("run-4");
  await until(() => !existsSync(file("run-4")), "one window delivers");
  assert.equal(first.writes.length, 6);
  assert.equal(second.writes.length, 0);
  await first.emit("session_shutdown");
  await second.listening();
  queue("run-5");
  await until(() => !existsSync(file("run-5")), "second window took over");
  assert.equal(second.writes.length, 1);

  // A crashed follower is restarted, and the result is still there.
  spawnSync("pkill", ["-KILL", "-P", String(process.pid), "-f", "sysop-results"]);
  queue("run-6");
  await until(() => !existsSync(file("run-6")), "follower restarted");
  assert(second.alerts.some((text) => text.includes("retrying")));
  await second.emit("session_shutdown");
  await pause();
  assert.equal(spawnSync("pgrep", ["-P", String(process.pid), "-f", "sysop-results"]).status, 1, "no follower left behind");

  // A workspace of sysop-remote follows its host over SSH, and only that.
  const hosts = join(home, "hosts");
  mkdirSync(hosts);
  process.env.FAKE_HOSTS = hosts;
  symlinkSync(fileURLToPath(new URL("./fake-ssh", import.meta.url)), join(bin, "ssh"));
  const alpha = join(hosts, "alpha");
  spawnSync(fileURLToPath(new URL("./fake-host.sh", import.meta.url)), [alpha, "alpha-node"]);
  const remoteBox = join(alpha, "home", ".sysop", "outbox");
  mkdirSync(remoteBox, { recursive: true, mode: 0o700 });
  chmodSync(join(alpha, "home", ".sysop"), 0o700);
  const workspace = join(home, ".sysop", "alpha");
  mkdirSync(workspace);
  const configure = (fields) => writeFileSync(join(workspace, "remote.json"),
    JSON.stringify({ sysop: 1, host: "alpha", hostname: "alpha-node", cwd: "/srv/project", ...fields }));
  configure({});

  // An older sysop on the host does not know the options used here.
  writeFileSync(join(alpha, "bin", "sysop-results"), "#!/bin/sh\necho 'usage: old'; exit 2\n", { mode: 0o755 });
  queue("remote-1", { session_id: "session-r" }, remoteBox);
  queue("local-1", { session_id: "session-r" });
  const remote = pi("session-r", true, workspace);
  await remote.emit("session_start");
  // sysop missing or outdated on the host: say so, keep trying, deliver once installed.
  await until(() => remote.alerts.some((text) => text.includes("run: sysop-remote install alpha")), "missing sysop");
  rmSync(join(alpha, "bin", "sysop-results"));
  symlinkSync(fileURLToPath(new URL("../bin/sysop-results", import.meta.url)), join(alpha, "bin", "sysop-results"));
  await until(() => !existsSync(join(remoteBox, "remote-1.json")), "remote result");
  assert.match(await remote.command(), /listening for sysop-sudo results on alpha/);
  assert.equal(remote.writes.length, 1);
  assert.match(remote.writes[0].message.content, /SSH destination: "alpha"/);
  assert(existsSync(file("local-1")), "a remote session does not take local results");
  rmSync(file("local-1"));
  for (const call of readFileSync(join(hosts, "calls"), "utf8").trim().split("\n")) {
    assert(call.includes("BatchMode=yes") && call.includes("StrictHostKeyChecking=yes") && !call.includes(" -R "));
  }

  // The connection drops while the host has a result: it arrives afterwards.
  writeFileSync(join(alpha, "offline"), "");
  spawnSync("pkill", ["-KILL", "-P", String(process.pid), "-f", "--", "--follow"]);
  queue("remote-2", { session_id: "session-r" }, remoteBox);
  await pause();
  assert(existsSync(join(remoteBox, "remote-2.json")));
  rmSync(join(alpha, "offline"));
  await until(() => !existsSync(join(remoteBox, "remote-2.json")), "reconnected");
  assert.equal(remote.writes.length, 2);
  await remote.emit("session_shutdown");

  // Another machine behind the alias, or broken settings: stop, never go local.
  configure({ hostname: "other-node" });
  queue("remote-3", { session_id: "session-w" }, remoteBox);
  queue("local-3", { session_id: "session-w" });
  const wrong = pi("session-w", true, workspace);
  await wrong.emit("session_start");
  await until(() => wrong.alerts.some((text) => /stopped: wrong host: expected other-node, got alpha-node/.test(text)), "wrong host");
  configure({ host: "-oProxyCommand=x" });
  const invalid = pi("session-w", true, workspace);
  await invalid.emit("session_start");
  assert.match(invalid.alerts.at(-1), /invalid remote.json/);
  await pause();
  assert.equal(wrong.writes.length + invalid.writes.length, 0);
  assert(existsSync(join(remoteBox, "remote-3.json")) && existsSync(file("local-3")));
  rmSync(file("local-3"));
  rmSync(join(bin, "ssh"));

  // Without the bundle there is a clear status and no retry loop.
  process.env.PATH = bin;
  const missing = pi("session-2");
  await missing.emit("session_start");
  await pause();
  assert.match(await missing.command(), /sysop-results not found/);
  // An unknown protocol is reported instead of guessed at.
  writeFileSync(join(bin, "sysop-results"), `#!/bin/sh\necho '{"type":"hello","protocol":99}'\nread x\n`, { mode: 0o755 });
  const newer = pi("session-3");
  await newer.emit("session_start");
  await until(() => newer.alerts.some((text) => text.includes("unsupported sysop-results version")), "protocol check");
} finally {
  await Promise.all(live.map((window) => window.emit("session_shutdown")));
  for (const key of ["HOME", "PATH"]) process.env[key] = originalEnv[key];
  delete process.env.FAKE_HOSTS;
  rmSync(home, { recursive: true, force: true });
}
console.log("Pi result delivery tests passed");
