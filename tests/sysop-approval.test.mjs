// Standalone POSIX smoke test; requires Pi 1.10.0's node_modules and OpenSSH.
// PI_NODE_MODULES=/path/to/node_modules node --test tests/sysop-approval.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, hostname, userInfo } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const modules = process.env.PI_NODE_MODULES ?? join(homedir(), ".pi/agent/install/releases/1.10.0/node_modules");
const require = createRequire(import.meta.url);
const { createJiti } = require(join(modules, "jiti"));
const jiti = createJiti(import.meta.url, { fsCache: false, alias: { typebox: join(modules, "typebox/build/index.mjs") } });
const register = await jiti.import(fileURLToPath(new URL("../share/sysop/pi/sysop-approval.ts", import.meta.url)), { default: true });

// Both sysop and ssh resolve to this fixture; neither is actually run.
const fakeSysop = `#!${process.execPath}
const { writeFileSync, readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const dir = process.env.TEST_SYSOP_DIR;
writeFileSync(join(dir, 'args'), JSON.stringify(process.argv.slice(2)));
const raw = readFileSync(join(dir, 'challenge'));
process.stdout.write(raw.subarray(0, 43));
setTimeout(() => process.stdout.write(raw.subarray(43)), 15);
process.stderr.write('fixture stderr\\n');
const readyId = 'c0DEFACE-1234-4567-89ab-ABCDEF012345';
let reply = '';
let signed = false;
process.stdin.on('data', chunk => {
  reply += chunk;
  if (!reply.endsWith('\\n')) return;
  if (!signed) {
    const signature = join(dir, 'signature');
    writeFileSync(signature, Buffer.from(reply.trim(), 'base64'));
    execFileSync('/usr/bin/ssh-keygen', ['-Y', 'verify', '-I', 'test', '-n', 'sysop-approval-v1', '-f', join(dir, 'allowed'), '-s', signature], { input: raw });
    signed = true;
    reply = '';
    process.stdout.write('sysop-ready-v1 ');
    setTimeout(() => process.stdout.write((process.env.TEST_INVALID_READY ? 'not-a-uuid' : readyId) + '\\n'), 15);
    return;
  }
  if (reply !== readyId + '\\n') process.exit(41);
  process.stdout.write('verified same raw line and exact ready UUID\\n' + 'x'.repeat(24000), () => process.exit(0));
});
`;

test("one-run approval using mock sysop/ssh and disposable real OpenSSH key", { timeout: 15_000 }, async () => {
  const dir = mkdtempSync("/tmp/sysop-ext-test-");
  const oldEnv = process.env;
  try {
    const key = join(dir, "key");
    const signed = join(dir, "signed");
    execFileSync("/usr/bin/ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", key]);
    writeFileSync(join(dir, "allowed"), "test " + readFileSync(key + ".pub", "utf8"));
    process.env = { ...oldEnv, PATH: `${dir}:${oldEnv.PATH}`, SYSOP_APPROVAL_KEY: key, TEST_SYSOP_DIR: dir };
    for (const command of ["sysop", "ssh"]) writeFileSync(join(dir, command), fakeSysop, { mode: 0o700 });
    writeFileSync(join(dir, "ssh-keygen"), `#!/bin/sh\n: > '${signed}'\nexec /usr/bin/ssh-keygen "$@"\n`, { mode: 0o700 });
    let tool;
    register({ on() {}, registerTool(value) { tool = value; } });
    const run = (req, confirm, signal, hasUI = true) => tool.execute("id", req, signal, undefined, { hasUI, ui: { confirm } });
    const req = { target: "local", project: "/demo/project's space", action: "run", script: "fix.sh", riskAssessment: "Risk: restart a service" };
    const challenge = {
      protocol: "sysop-approval-v1", nonce: "test-nonce", host: hostname(), user: userInfo().username,
      project: req.project, action: "apply", script: req.script, sha256: "b".repeat(64),
      review: "first\n内容\n" + "X".repeat(50_000) + "\nLast reviewed line",
    };
    // Include whitespace a reserialization would discard, as well as a large split frame.
    const wire = patch => ` ${JSON.stringify({ ...challenge, ...patch }).replaceAll(",", ", ")} \r\n`;
    const put = raw => writeFileSync(join(dir, "challenge"), raw);
    put(wire());
    let file;
    const success = await run(req, async (_title, msg, opts) => {
      assert.equal(existsSync(signed), false);
      assert.ok(msg.includes(`Target: ${req.target}. Script: ${req.script}`));
      file = msg.match(/\/tmp\/sysop-review-[^/]+\/review.txt/)[0];
      assert.equal(statSync(file).mode & 0o777, 0o400);
      const review = readFileSync(file, "utf8");
      assert.ok(review.includes(challenge.sha256) && review.includes(challenge.review) && review.includes(req.riskAssessment));
      assert.ok(opts.timeout > 0);
      return true;
    });
    assert.equal(success.isError, false, JSON.stringify(success));
    assert.equal(success.details.readyEchoAttempted, true);
    assert.match(success.content[0].text, /verified same raw line and exact ready UUID[\s\S]*Output truncated[\s\S]*fixture stderr/);
    assert.doesNotMatch(success.content[0].text, /sysop-ready-v1/);
    assert.equal(existsSync(file), false);
    const args = () => JSON.parse(readFileSync(join(dir, "args"), "utf8"));
    assert.deepEqual(args(), ["--sysop-path", req.project, "--sudo", "--no-continue", req.script]);
    rmSync(signed);
    assert.equal((await run(req, async () => false)).isError, true);
    const controller = new AbortController();
    assert.equal((await run(req, async () => { controller.abort(); return true; }, controller.signal)).details.approvalSent, false);
    assert.equal(existsSync(signed), false);
    let prompts = 0;
    const countPrompt = async () => { prompts++; return false; };
    for (const raw of [wire({ action: "undo" }), wire().replace('"action":', '"action":"undo","action":'), wire({ review: "X".repeat(256 * 1024) }), wire() + "premature stdout\n"]) {
      put(raw);
      assert.equal((await run(req, countPrompt)).details.approvalSent, false);
    }
    assert.equal((await run(req, countPrompt, undefined, false)).details.approvalSent, false);
    assert.equal(prompts, 0);
    assert.equal(existsSync(signed), false);
    put(wire());
    process.env.TEST_INVALID_READY = "1";
    const invalidReady = await run(req, async () => true);
    delete process.env.TEST_INVALID_READY;
    assert.equal(invalidReady.isError, true);
    assert.equal(invalidReady.details.approvalSent, true);
    assert.equal(invalidReady.details.readyEchoAttempted, false);
    put(wire({ review: "review for undo", script: "fix.sh.undo", action: "undo", user: "operator" }));
    const remote = await run({ target: "operator@host-alias", project: req.project, action: "undo", riskAssessment: req.riskAssessment }, async () => true);
    assert.equal(remote.isError, false, JSON.stringify(remote));
    assert.deepEqual(args().slice(-3), ["--", "operator@host-alias", "'sysop' '--sysop-path' '/demo/project'\\''s space' '--sudo' '--no-continue' '--undo'"]);
  } finally {
    process.env = oldEnv;
    rmSync(dir, { recursive: true, force: true });
  }
});
