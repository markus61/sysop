// Load sysop-remote.ts with a real Pi and drive its tools through a fake host.
// argv[2]: dist/core/extensions/loader.js of the Pi to test.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const { loadExtensions } = await import(pathToFileURL(process.argv[2]));
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const text = (result) => result.content.filter((part) => part.type === "text").map((part) => part.text).join("\n");
// Older versions of Pi throw for a failed command, newer ones return it.
async function fails(run, expected, label) {
  const [ok, shown] = await run.then((result) => [!result.isError && !expected?.test(text(result)), text(result)], (error) => [false, String(error)]);
  assert(!ok, `${label ?? expected}: ${shown}`);
  if (expected) assert.match(shown, expected, label);
}
const base = mkdtempSync(join(tmpdir(), "sysop-router-"));
try {
  const hosts = join(base, "hosts");
  const host = join(hosts, "alpha");
  const project = join(base, "project");
  for (const path of [hosts, project, join(base, "bin")]) mkdirSync(path);
  spawnSync(here("./fake-host.sh"), [host, "alpha-node"]);
  symlinkSync(here("./fake-ssh"), join(base, "bin/ssh"));
  Object.assign(process.env, { FAKE_HOSTS: hosts, PATH: `${join(base, "bin")}:${process.env.PATH}` });

  async function load(name, config) {
    const cwd = join(base, name);
    const file = join(cwd, ".pi/extensions/sysop-remote.ts");
    mkdirSync(join(cwd, ".pi/extensions"), { recursive: true });
    copyFileSync(here("../share/sysop-agent/pi/sysop-remote.ts"), file);
    writeFileSync(join(cwd, "INIT.md"), "LOCAL GUIDE\n");
    if (config !== undefined) writeFileSync(join(cwd, "remote.json"), typeof config === "string" ? config : JSON.stringify(config));
    const { extensions, errors } = await loadExtensions([file], cwd);
    assert.deepEqual(errors, []);
    const [extension] = extensions;
    const ctx = { cwd, sessionManager: { getSessionId: () => "session-1", getSessionFile: () => undefined } };
    const call = (tool, params, signal) => extension.tools.get(tool).definition.execute("test", params, signal, undefined, ctx);
    return { cwd, extension, call };
  }
  const good = { sysop: 1, host: "alpha", hostname: "alpha-node", cwd: project,
    env: { SYSOP_PATH: project, PATH: `${host}/bin:/usr/bin:/bin` } };
  const { cwd, extension, call } = await load("alpha", good);

  assert.deepEqual([...extension.tools.keys()].sort(), ["bash", "edit", "read", "write"]);
  assert.match(extension.tools.get("bash").definition.description, /execute on alpha via SSH/);
  assert.match(text(await call("bash", { command: "uname -n; pwd; echo $SYSOP_PATH" })), new RegExp(`alpha-node.example.net\n${project}\n${project}`));
  const name = "sp ace $x 'q' $(printf BAD).txt";
  await call("write", { path: name, content: "alpha\nbeta — $HOME `x`\n" });
  assert.equal(readFileSync(join(project, name), "utf8"), "alpha\nbeta — $HOME `x`\n");
  assert(!existsSync(join(cwd, name)), "relative paths are on the host");
  await call("edit", { path: name, edits: [{ oldText: "alpha", newText: "ALPHA" }] });
  assert.match(text(await call("read", { path: join(project, name) })), /^ALPHA/);

  // The guide is the only file from this computer, also if the host has one.
  writeFileSync(join(project, "INIT.md"), "OUTDATED ON HOST\n");
  for (const path of ["INIT.md", join(project, "INIT.md")]) assert.match(text(await call("read", { path })), /LOCAL GUIDE/);
  assert.match(text(await call("bash", { command: "cat INIT.md" })), /OUTDATED/);
  await fails(call("read", { path: "AGENTS.md" }));

  await fails(call("bash", { command: "exit 7" }), /code 7/);
  await fails(call("bash", { command: "sleep 3", timeout: 0.2 }), /timed out|timeout/i);
  assert.equal(extension.handlers.get("tool_call")[0]({ toolName: "grep" }).block, true);
  assert.equal(extension.handlers.get("tool_call")[0]({ toolName: "bash" }), undefined);
  const { operations } = extension.handlers.get("user_bash")[0]();
  let output = "";
  await operations.exec("uname -n; echo $PI_SESSION_ID", cwd, { env: { PI_SESSION_ID: "s-1", SECRET: "no" }, onData: (data) => { output += data; } });
  assert.match(output, /alpha-node\.example\.net\ns-1\n/);

  // Every failure ends without running anything, here or there.
  const marker = join(base, "must-not-exist");
  for (const [label, config, expected] of [
    ["missing", undefined, /workspace disabled/], ["invalid", "{", /workspace disabled/],
    ["old-format", { host: "alpha", cwd: project }, /sysop-remote add/],
    ["option", { ...good, host: "-oProxyCommand=x" }, /workspace disabled/],
    ["wrong-host", { ...good, hostname: "other" }, /hostname mismatch|code 125/],
    ["offline", { ...good, host: "beta" }, /255/],
  ]) {
    const broken = await load(label, config);
    await fails(broken.call("bash", { command: `touch ${marker}` }), expected, label);
    await fails(broken.call("write", { path: marker, content: "x" }), undefined, label);
    if (!label.startsWith("w") && label !== "offline") await fails(broken.call("read", { path: "INIT.md" }), undefined, label);
    assert(!existsSync(marker), label);
  }
} finally {
  rmSync(base, { recursive: true, force: true });
}
console.log("remote tool routing tests passed");
