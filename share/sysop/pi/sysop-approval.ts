import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { hostname, userInfo } from "node:os";
import { posix } from "node:path";
import { TextDecoder } from "node:util";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { type Static, Type } from "typebox";

const PROTOCOL = "sysop-approval-v1";
const READY_PREFIX = "sysop-ready-v1 ";
const READY_BYTES = READY_PREFIX.length + 36 + 1;
const MAX_LINE = 256 * 1024; // Wire bytes, including the final LF.
const OUTPUT_LIMIT = 12 * 1024; // Per stream; continue draining after the limit.
const REVIEW_MS = 180_000;
const parameters = Type.Object({
  target: Type.String({ description: "Explicitly 'local', an SSH alias, or account@alias." }),
  project: Type.String({ description: "Absolute canonical sysop project path on that host." }),
  action: Type.Union([Type.Literal("run"), Type.Literal("undo")]),
  script: Type.Optional(Type.String({ description: "Exact script basename for run; omit for undo (undo the last applied run)." })),
  riskAssessment: Type.String({ maxLength: 8192, description: "Explain expected effects, risks, and rollback for the operator." }),
}, { additionalProperties: false });
type Request = Static<typeof parameters>;

const targetPattern = /^(?:[A-Za-z0-9_][A-Za-z0-9_.-]*@)?[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
const scriptPattern = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,254}$/;
const invisible = /[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u;

function validateRequest(req: Request) {
  if (typeof req.target !== "string" || req.target.length > 255 || !targetPattern.test(req.target)) {
    throw new Error("Specify local, an SSH alias, or account@alias.");
  }
  if (typeof req.project !== "string" || !posix.isAbsolute(req.project) || req.project.length > 4096 || invisible.test(req.project)) {
    throw new Error("Specify an absolute canonical sysop project path.");
  }
  if (req.action === "run" ? typeof req.script !== "string" || !scriptPattern.test(req.script)
    : req.action !== "undo" || req.script !== undefined) {
    throw new Error("Run requires an explicit script basename; undo does not accept a script.");
  }
  if (typeof req.riskAssessment !== "string" || !req.riskAssessment.trim() || Buffer.byteLength(req.riskAssessment) > 8192) {
    throw new Error("Supply a nonempty risk assessment (at most 8 KiB).");
  }
}

const fields = ["protocol", "nonce", "host", "user", "project", "action", "script", "sha256", "review"] as const;
type Challenge = Record<typeof fields[number], string>;

function parseChallenge(raw: Buffer, req: Request): Challenge {
  // Decode only for review/validation. Never round-trip the bytes used for signing.
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
  const c: Challenge = JSON.parse(text);
  if (!c || typeof c !== "object" || Object.keys(c).length !== fields.length
    || fields.some(k => !Object.hasOwn(c, k) || typeof c[k] !== "string" || !c[k].trim())
    // All values are strings. Extra string tokens in an otherwise valid object mean duplicate keys.
    || text.match(/"(?:[^"\\]|\\[\s\S])*"/g)?.length !== fields.length * 2
    || c.protocol !== PROTOCOL || c.action !== (req.action === "run" ? "apply" : "undo") || c.project !== req.project
    || !scriptPattern.test(c.script) || (req.action === "run" && c.script !== req.script)
    || !/^[0-9a-fA-F]{64}$/.test(c.sha256)
    || [c.nonce, c.host, c.user].some(s => s.length > 255 || invisible.test(s))) {
    throw new Error("Invalid challenge or challenge does not match the requested project, action, and script.");
  }
  const explicitAccount = req.target.includes("@") ? req.target.split("@")[0] : undefined;
  if (explicitAccount !== undefined && c.user !== explicitAccount) {
    throw new Error("Challenge account does not match the requested SSH account.");
  }
  if (req.target === "local" && (c.host !== hostname() || c.user !== userInfo().username)) {
    throw new Error("Challenge host or account does not match the local operator process.");
  }
  return c;
}

// Keep ordinary source text literal. When necessary, use a reversible escape
// for control/invisible characters rather than letting them alter its display.
function printable(text: string): string {
  const unsafe = (ch: string) => ch !== "\n" && ch !== "\t" && invisible.test(ch);
  if (![...text].some(unsafe)) return text;
  return "[Escaped text: \\\\ denotes a literal backslash; \\u{HEX} denotes a code point.]\n"
    + Array.from(text, ch => unsafe(ch) ? `\\u{${ch.codePointAt(0)!.toString(16)}}` : ch === "\\" ? "\\\\" : ch).join("");
}

function reviewText(req: Request, c: Challenge): string {
  const metadata = fields.filter(k => k !== "review").map(k => `${k}: ${JSON.stringify(c[k])}`);
  return [
    "SYSOP — one privileged run", `Requested target: ${req.target}`, ...metadata,
    "", "--- Operator risk assessment (supplied by the caller, not verified) ---",
    printable(req.riskAssessment), "", "--- Wrapper snapshot review (all contents) ---",
    printable(c.review), "", "--- End of review ---", "",
  ].join("\n");
}

function bounded(limit: number) {
  const chunks: Buffer[] = [];
  let length = 0;
  let truncated = false;
  return {
    add(chunk: Buffer) {
      const take = Math.min(chunk.length, limit - length);
      if (take) chunks.push(Buffer.from(chunk.subarray(0, take)));
      length += take;
      truncated ||= take < chunk.length;
    },
    bytes: () => Buffer.concat(chunks, length),
    get length() { return length; },
    get truncated() { return truncated; },
  };
}

function wait<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const cleanup = () => signal.removeEventListener("abort", abort);
    const abort = () => { cleanup(); reject(signal.reason); };
    signal.addEventListener("abort", abort, { once: true });
    void operation.then(
      value => { cleanup(); if (signal.aborted) reject(signal.reason); else resolve(value); },
      error => { cleanup(); reject(error); },
    );
    if (signal.aborted) abort();
  });
}

function start(command: string, args: string[], env: NodeJS.ProcessEnv, signal: AbortSignal) {
  signal.throwIfAborted();
  // A new POSIX session prevents a legacy sysop from falling back to /dev/tty.
  const child = spawn(command, args, { stdio: "pipe", shell: false, detached: true, cwd: "/", env });
  const fault = new AbortController();
  const broken = (error: Error) => fault.abort(new Error(`${command}: process or pipe error (${(error as NodeJS.ErrnoException).code ?? "unknown"}).`));
  child.on("error", broken);
  for (const stream of [child.stdin, child.stdout, child.stderr]) stream.on("error", broken);
  const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => {
    child.once("close", (code, signal) => resolve({ code, signal }));
  });
  return {
    child, closed, signal: AbortSignal.any([signal, fault.signal]),
    stop() {
      child.stdin.destroy();
      child.stdout.destroy();
      child.stderr.destroy();
      const kill = (sig: NodeJS.Signals) => {
        if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
        try { process.kill(-child.pid, sig); } catch { /* Already gone. */ }
      };
      kill("SIGTERM");
      if (child.pid && child.exitCode === null && child.signalCode === null) {
        const timer = setTimeout(() => kill("SIGKILL"), 1000);
        void closed.then(() => clearTimeout(timer));
      }
    },
  };
}

const quote = (arg: string) => `'${arg.replaceAll("'", "'\\''")}'`;

function invocation(req: Request): [string, string[]] {
  const args = ["--sysop-path", req.project, "--sudo", "--no-continue", req.action === "undo" ? "--undo" : req.script!];
  if (req.target === "local") return ["sysop", args];
  return ["ssh", ["-T", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
    // Don't expose the local SSH agent, or reuse a connection that may already forward it.
    "-o", "ForwardAgent=no", "-o", "ControlPath=none", "-o", "ClearAllForwardings=yes",
    "--", req.target, ["sysop", ...args].map(quote).join(" ")]];
}

async function sign(raw: Buffer, key: string, signal: AbortSignal) {
  const signer = start("ssh-keygen", ["-Y", "sign", "-f", key, "-n", PROTOCOL, "-"], process.env, signal);
  const stdout = bounded(12 * 1024); // Base64 must fit the wrapper's 16 KiB reply limit.
  // Drain signer diagnostics but do not disclose the key path or signer's stderr in the tool result.
  signer.child.stderr.resume();
  signer.child.stdout.on("data", chunk => stdout.add(chunk));
  try {
    signer.child.stdin.end(raw);
    const result = await wait(signer.closed, signer.signal);
    const signature = stdout.bytes();
    if (result.code !== 0 || stdout.truncated || !/^-----BEGIN SSH SIGNATURE-----\n(?:[A-Za-z0-9+/=]+\n)+-----END SSH SIGNATURE-----\n$/.test(signature.toString("latin1"))) {
      throw new Error("ssh-keygen could not produce an SSH signature with SYSOP_APPROVAL_KEY.");
    }
    return signature.toString("base64") + "\n";
  } finally {
    signer.stop();
  }
}

function approvalProtocol(proc: ReturnType<typeof start>, output: ReturnType<typeof bounded>) {
  const fault = new AbortController();
  let phase: "challenge" | "quiet" | "ready" | "readyReceived" | "output" | "failed" = "challenge";
  let line = bounded(MAX_LINE);
  let received: (raw: Buffer) => void;
  const receive = () => new Promise<Buffer>(resolve => { received = resolve; });
  const challenge = receive();
  const fail = (message: string) => {
    phase = "failed";
    fault.abort(new Error(message));
  };
  proc.child.stdout.on("data", (chunk: Buffer) => {
    if (phase === "output") return output.add(chunk);
    if (phase === "failed") return;
    if (phase === "quiet" || phase === "readyReceived") {
      return fail("Unexpected sysop stdout before the final liveness echo.");
    }
    const end = chunk.indexOf(0x0a);
    if (end >= 0 && end !== chunk.length - 1) {
      return fail("Unexpected sysop stdout after a protocol line and before the next reply.");
    }
    line.add(chunk);
    if (line.truncated || (end === -1 && line.length === (phase === "challenge" ? MAX_LINE : READY_BYTES))) {
      return fail(phase === "challenge" ? "Approval challenge exceeds 256 KiB." : "Invalid sysop ready line length.");
    }
    if (end !== -1) {
      phase = phase === "challenge" ? "quiet" : "readyReceived";
      received(line.bytes());
    }
  });
  proc.child.stdout.once("end", () => {
    if (phase !== "output" && phase !== "failed") fail("sysop closed stdout before completing the approval handshake.");
  });
  return {
    signal: fault.signal, challenge,
    expectReady() {
      fault.signal.throwIfAborted();
      if (phase !== "quiet") throw new Error("Unexpected state before sending the sysop signature.");
      phase = "ready";
      line = bounded(READY_BYTES);
      return receive();
    },
    echoReady(raw: Buffer, nonce: string) {
      fault.signal.throwIfAborted();
      if (phase !== "readyReceived") throw new Error("No complete sysop ready line to acknowledge.");
      const echo = raw.subarray(READY_PREFIX.length);
      if (!raw.subarray(0, READY_PREFIX.length).equals(Buffer.from(READY_PREFIX))
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\n$/i.test(echo.toString("latin1"))
        || echo.subarray(0, -1).toString("latin1").toLowerCase() === nonce.toLowerCase()) {
        throw new Error("Invalid sysop ready line: expected sysop-ready-v1 and a fresh UUID.");
      }
      phase = "output";
      return echo; // Exact UUID bytes and LF; no normalization.
    },
  };
}

function deadline(signal: AbortSignal, ms: number) {
  return AbortSignal.any([signal, AbortSignal.timeout(ms)]);
}

export default function (pi: ExtensionAPI) {
  let active: AbortController | undefined;
  pi.on("session_shutdown", () => active?.abort(new Error("Pi session ended.")));
  pi.registerTool({
    name: "sysop_approval",
    label: "Sysop approval",
    description: "Request one local operator approval for a named sysop --sudo script or --undo. Captures up to 12 KiB each of stdout and stderr. Never retry a declined or indeterminate run automatically.",
    exposure: "model-only",
    executionMode: "sequential",
    parameters,
    async execute(_id, req, signal, onUpdate, ctx) {
      const result = (message: string, isError: boolean, details: { exitCode: number | null; signal: string | null; approvalSent: boolean; readyEchoAttempted: boolean }) => ({
        content: [{ type: "text" as const, text: message }], isError, details,
      });
      const details = { exitCode: null as number | null, signal: null as string | null, approvalSent: false, readyEchoAttempted: false };
      if (active) return result("Another sysop approval is already active.", true, details);
      const controller = active = new AbortController();
      const runSignal = AbortSignal.any([controller.signal, ...[signal, ctx.signal].filter((s): s is AbortSignal => !!s)]);
      const stdout = bounded(OUTPUT_LIMIT);
      const stderr = bounded(OUTPUT_LIMIT);
      let proc: ReturnType<typeof start> | undefined;
      let reviewDir: string | undefined;
      let message: string;
      let failed = true;
      try {
        if (!ctx.hasUI || typeof ctx.ui.confirm !== "function" || process.platform === "win32") {
          throw new Error("Sysop approval requires local Pi with a confirmation UI on a POSIX host.");
        }
        validateRequest(req);
        const { SYSOP_APPROVAL_KEY: key, ...env } = process.env;
        if (!key || !posix.isAbsolute(key)) throw new Error("Set SYSOP_APPROVAL_KEY to the absolute path of the operator's SSH signing key.");
        const [cmd, args] = invocation(req);
        onUpdate?.(result("Waiting for the sysop approval challenge…", false, { ...details }));
        const started = proc = start(cmd, args, env, runSignal);
        const { child } = started;
        child.stderr.on("data", chunk => stderr.add(chunk));
        const live = new AbortController();
        const gone = () => live.abort(new Error("sysop stopped waiting for approval."));
        child.once("exit", (code, signal) => { details.exitCode = code; details.signal = signal; gone(); });
        child.stdout.once("end", gone);
        child.stdin.once("close", gone);
        const protocol = approvalProtocol(started, stdout);
        const waiting = AbortSignal.any([started.signal, protocol.signal, live.signal]);
        const raw = await wait(protocol.challenge, deadline(waiting, 30_000));
        const challenge = parseChallenge(raw, req);
        waiting.throwIfAborted();

        // The pi-gui confirm body is not a review viewport. Stage the *entire*
        // review before prompting, in the local OS's private temporary directory.
        reviewDir = mkdtempSync("/tmp/sysop-review-"); // 0700, unique, not under the project
        const file = `${reviewDir}/review.txt`;
        writeFileSync(file, reviewText(req, challenge), { flag: "wx", mode: 0o400 });
        onUpdate?.(result("Waiting for local review and confirmation…", false, { ...details }));
        const confirmation = deadline(waiting, REVIEW_MS);
        confirmation.throwIfAborted();
        const confirmed = await wait(ctx.ui.confirm(
          "Approve one privileged sysop run?",
          `Open ${file} on this local machine in a plain-text viewer before approving. Target: ${req.target}. Script: ${challenge.script} (${challenge.action}). Read the entire snapshot and risk assessment while this dialog stays open. If you cannot inspect the file or do not agree, cancel.`,
          { signal: confirmation, timeout: REVIEW_MS },
        ), confirmation);
        if (confirmed !== true) throw new Error("Local approval was declined, dismissed, or timed out.");
        waiting.throwIfAborted();
        const signature = await sign(raw, key, deadline(waiting, 30_000));
        waiting.throwIfAborted();
        if (child.stdin.destroyed || !child.stdin.writable) throw new Error("sysop approval pipe is no longer writable.");
        const ready = protocol.expectReady();
        details.approvalSent = true;
        child.stdin.write(signature); // Keep the same pipe open for the final liveness exchange.
        const readyLine = await wait(ready, deadline(waiting, 30_000));
        waiting.throwIfAborted();
        if (child.stdin.destroyed || !child.stdin.writable) throw new Error("sysop liveness pipe is no longer writable.");
        const echo = protocol.echoReady(readyLine, challenge.nonce);
        // Mark before writing: an error/cancel can occur after the echo reached sysop.
        details.readyEchoAttempted = true;
        child.stdin.write(echo);
        onUpdate?.(result("Final liveness echo submitted; waiting for sysop to finish…", false, { ...details }));
        const status = await wait(started.closed, deadline(started.signal, 10 * 60_000));
        details.exitCode = status.code;
        details.signal = status.signal;
        message = `sysop finished (exit ${status.code ?? "unknown"}${status.signal ? `, ${status.signal}` : ""}).`;
        failed = status.code !== 0;
      } catch (error) {
        const reason = error instanceof SyntaxError ? "Invalid JSON in the first sysop stdout line."
          : error instanceof Error ? error.message : "Cancelled.";
        message = details.readyEchoAttempted ? `Final liveness echo was attempted; run outcome may be unknown. ${reason}`
          : details.approvalSent ? `Approval was submitted, but no final liveness echo was sent. ${reason}`
          : `No approval sent. ${reason}`;
      } finally {
        proc?.stop();
        active = undefined;
        if (reviewDir) {
          try { rmSync(reviewDir, { recursive: true, force: true }); }
          catch { ctx.ui.notify(`Could not remove the private sysop review at ${reviewDir}. Remove it locally.`, "warning"); }
        }
      }
      for (const [label, output] of [["stdout", stdout], ["stderr", stderr]] as const) {
        const lines = output.bytes().toString("utf8").split("\n");
        const rendered = Buffer.from(printable(lines.slice(0, 1000).join("\n")));
        const truncated = output.truncated || lines.length > 1000 || rendered.length > OUTPUT_LIMIT;
        const text = rendered.subarray(0, OUTPUT_LIMIT).toString("utf8");
        if (text || truncated) message += `\n\n${label}:\n${text}${truncated ? "\n[Output truncated]" : ""}`;
      }
      return result(message, failed, { ...details });
    },
  });
}
