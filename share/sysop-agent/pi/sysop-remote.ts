// Route Pi's tools to the host named in this workspace's remote.json.
//
// `sysop-remote add <host>` copies this file to <workspace>/.pi/extensions/.
// Edit the copy in the package, not the one in a workspace.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import {
  type ExtensionAPI, type BashOperations,
  createBashTool, createReadTool, createWriteTool, createEditTool,
} from "@earendil-works/pi-coding-agent";

const quote = (s: string) => "'" + s.replace(/'/g, "'\\''") + "'";
const HOST = /^[A-Za-z0-9_][A-Za-z0-9_.@-]{0,254}$/;
const remoteTools = new Set(["bash", "read", "write", "edit", "ask_user"]);
const allowedEnv = new Set(["SYSOP_PATH", "OKF_BUNDLE", "SYSOP_SCRIPTS_DIR", "SYSOP_STATE_DIR", "OKF_SCANNER", "OKF_VALIDATOR", "AI_AGENT", "PATH"]);
const sessionKeys = ["PI_SESSION_ID", "PI_SESSION_FILE", "PI_PROVIDER", "PI_MODEL", "PI_REASONING_LEVEL"];

export default function (pi: ExtensionAPI) {
  const localRoot = resolve(dirname(__filename), "../..");
  let host = "an unknown host";
  let hostname = "";
  let remoteRoot = "/";
  let workspaceExports = "";
  let configError: string | undefined;
  // Still replace the local tools if the configuration is missing or invalid.
  // Throwing here would let Pi start with its tools for this computer.
  try {
    const config = JSON.parse(readFileSync(join(localRoot, "remote.json"), "utf8"));
    if (config?.sysop !== 1 || typeof config.host !== "string" || !HOST.test(config.host) ||
        typeof config.hostname !== "string" || !HOST.test(config.hostname) ||
        typeof config.cwd !== "string" || !isAbsolute(config.cwd) || config.cwd.includes("\0")) {
      throw new Error("expected sysop, host, hostname and an absolute cwd");
    }
    if (config.env !== undefined && (!config.env || typeof config.env !== "object" || Array.isArray(config.env))) {
      throw new Error("env must be an object");
    }
    workspaceExports = Object.entries(config.env ?? {}).map(([key, value]) => {
      if (!allowedEnv.has(key) || typeof value !== "string" || value.includes("\0")) {
        throw new Error(`unsupported environment setting: ${key}`);
      }
      return `export ${key}=${quote(value)}; `;
    }).join("");
    ({ host, hostname } = config);
    remoteRoot = resolve(config.cwd);
  } catch (error) {
    configError = `SSH workspace disabled: invalid or missing remote.json (${error instanceof SyntaxError ? "invalid JSON" : (error as Error).message}). Run sysop-remote add <host>.`;
  }

  const mapPath = (p: string) => {
    const absolute = resolve(remoteRoot, p);
    if (absolute === localRoot) return remoteRoot;
    if (absolute.startsWith(localRoot + sep)) return join(remoteRoot, absolute.slice(localRoot.length + 1));
    return absolute; // /etc/foo, /tmp/foo, etc. refer to the remote machine.
  };

  function run(command: string, options: {
    signal?: AbortSignal; timeout?: number; input?: string;
    onData?: (data: Buffer) => void;
  } = {}): Promise<{ output: Buffer; exitCode: number }> {
    return new Promise((resolveResult, reject) => {
      if (configError) { reject(new Error(configError)); return; }
      if (options.signal?.aborted) { reject(new Error("SSH operation aborted")); return; }
      // An alias can change its meaning; never run anything on the wrong host.
      const verify = `actual=$(uname -n) && [ "\${actual%%.*}" = ${quote(hostname)} ] || { printf 'SSH hostname mismatch: expected %s, got %s\\n' ${quote(hostname)} "$actual" >&2; exit 125; }; `;
      const child = spawn("ssh", [
        "-T", "-x", "-a", "-o", "ClearAllForwardings=yes", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
        "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=2",
        "-o", "LogLevel=ERROR", "--", host,
        "/bin/bash --noprofile --norc -c " + quote(verify + workspaceExports + command),
      ], { stdio: ["pipe", "pipe", "pipe"] });
      const chunks: Buffer[] = [];
      let bytes = 0, stderr = "", failure: Error | undefined;
      let killTimer: ReturnType<typeof setTimeout> | undefined;
      const stop = (error: Error) => {
        if (failure) return;
        failure = error;
        child.kill("SIGTERM");
        killTimer = setTimeout(() => child.kill("SIGKILL"), 1000);
        killTimer.unref();
      };
      const abort = () => stop(new Error("SSH operation aborted"));
      options.signal?.addEventListener("abort", abort, { once: true });
      const seconds = options.timeout ?? 30;
      const timer = setTimeout(() => stop(new Error(`SSH operation timed out after ${seconds}s`)), seconds * 1000);
      const cleanup = () => {
        clearTimeout(timer);
        if (killTimer) clearTimeout(killTimer);
        options.signal?.removeEventListener("abort", abort);
      };
      child.stdout.on("data", (data: Buffer) => {
        if (options.onData) options.onData(data);
        else {
          bytes += data.length;
          if (bytes > 64 * 1024 * 1024) stop(new Error("Remote file exceeds 64 MiB read limit"));
          else chunks.push(data);
        }
      });
      child.stderr.on("data", (data: Buffer) => {
        if (options.onData) options.onData(data);
        else stderr = (stderr + data.toString()).slice(-8192);
      });
      child.stdin.on("error", (error: NodeJS.ErrnoException) => {
        if (error.code !== "EPIPE") stop(error);
      });
      child.on("error", (error) => { cleanup(); reject(error); });
      child.on("close", (code, signal) => {
        cleanup();
        if (failure) reject(failure);
        else if (code === null) reject(new Error(`SSH terminated by ${signal}`));
        else if (!options.onData && code !== 0) reject(new Error(`SSH remote command failed (${code}): ${stderr}`));
        else resolveResult({ output: Buffer.concat(chunks), exitCode: code });
      });
      child.stdin.end(options.input);
      if (options.signal?.aborted) abort();
    });
  }

  const bashOps: BashOperations = {
    async exec(command, cwd, options) {
      const exports = sessionKeys.filter((key) => options.env?.[key] !== undefined)
        .map((key) => `export ${key}=${quote(options.env![key]!)}; `).join("");
      const { exitCode } = await run(`${exports}cd -- ${quote(mapPath(cwd))} || exit $?;\n${command}`, {
        ...options, timeout: options.timeout ?? 120,
      });
      return { exitCode };
    },
  };
  const bash = createBashTool(localRoot, { operations: bashOps });
  pi.registerTool({ ...bash, description: bash.description + ` Commands execute on ${host} via SSH, never locally.`,
    promptSnippet: `Execute commands on ${host} via SSH`,
    promptGuidelines: [`bash executes on ${host}, starting in ${remoteRoot}. Do not add another ssh wrapper.`] });

  // Per-call operations propagate cancellation to SSH file I/O.
  const fileOps = (signal?: AbortSignal) => ({
    readFile: async (p: string) => (await run(`cat -- ${quote(mapPath(p))}`, { signal })).output,
    access: async (p: string) => { await run(`test -r ${quote(mapPath(p))}`, { signal }); },
    writeFile: async (p: string, content: string) => {
      await run(`cat > ${quote(mapPath(p))}`, { signal, input: content });
    },
    mkdir: async (p: string) => { await run(`mkdir -p -- ${quote(mapPath(p))}`, { signal }); },
    detectImageMimeType: async (p: string) => {
      const script = "import sys; b=open(sys.argv[1], 'rb').read(12); print('image/png' if b.startswith(bytes.fromhex('89504e470d0a1a0a')) else 'image/jpeg' if b.startswith(bytes.fromhex('ffd8ff')) else 'image/gif' if b[:6] in (b'GIF87a',b'GIF89a') else 'image/webp' if b[:4]==b'RIFF' and b[8:12]==b'WEBP' else '')";
      const mime = (await run(`python3 -c ${quote(script)} ${quote(mapPath(p))}`, { signal })).output.toString().trim();
      return mime || null;
    },
  });
  const guide = join(localRoot, "INIT.md");
  // Pi lists the skills of this computer in the prompt; hosts do not have them.
  let skills: { filePath: string; baseDir: string }[] = [];
  const isSkillFile = (p: string) => isAbsolute(p) && skills.some(({ filePath, baseDir }) =>
    resolve(p) === resolve(filePath) ||
    // A skill that is a single .md file does not own the directory around it.
    (basename(filePath) === "SKILL.md" && resolve(p).startsWith(resolve(baseDir) + sep)));
  const read = createReadTool(localRoot);
  pi.registerTool({ ...read, description: read.description + ` Reads from ${host}, not local files. Only INIT.md and the files of the listed skills come from this computer.`,
    promptSnippet: `Read files on ${host} via SSH`,
    async execute(id, params, signal, update) {
      // The only local files: hosts have no agent instructions of their own.
      if (!configError && isSkillFile(params.path)) return read.execute(id, params, signal, update);
      if (!configError && mapPath(params.path) === join(remoteRoot, "INIT.md")) {
        return read.execute(id, { ...params, path: guide }, signal, update);
      }
      return createReadTool(remoteRoot, { operations: fileOps(signal) }).execute(id, params, signal, update);
    } });
  const write = createWriteTool(localRoot);
  pi.registerTool({ ...write, description: write.description + ` Writes to ${host}, not local files.`,
    promptSnippet: `Write files on ${host} via SSH`,
    async execute(id, params, signal, update) {
      return createWriteTool(remoteRoot, { operations: fileOps(signal) }).execute(id, params, signal, update);
    } });
  const edit = createEditTool(localRoot);
  pi.registerTool({ ...edit, description: edit.description + ` Edits on ${host}, not local files.`,
    promptSnippet: `Edit files on ${host} via SSH`,
    async execute(id, params, signal, update) {
      const ops = fileOps(signal);
      return createEditTool(remoteRoot, { operations: { ...ops,
        access: async (p) => { await run(`test -r ${quote(mapPath(p))} && test -w ${quote(mapPath(p))}`, { signal }); },
      } }).execute(id, params, signal, update);
    } });

  pi.on("session_start", (_event, ctx) => {
    pi.setActiveTools(pi.getActiveTools().filter((name) => remoteTools.has(name)));
    ctx.ui.setStatus("ssh", configError ? "SSH: configuration error" : `SSH target: ${host}:${remoteRoot}`);
  });
  pi.on("tool_call", (event) => {
    if (!remoteTools.has(event.toolName)) return { block: true, reason: "Tool not routed to the SSH target. Use remote bash/read/write/edit." };
  });
  pi.on("user_bash", () => ({ operations: bashOps }));
  pi.on("before_agent_start", (event) => {
    skills = event.systemPromptOptions?.skills ?? [];
    return { systemPrompt: event.systemPrompt + `\n\n${configError ?? `SSH workspace: ${host}:${remoteRoot}. bash/read/write/edit operate ONLY on ${host}; the host name is checked before each operation.`} Stop on any SSH or host name failure; never fall back to local tools. Relative paths are relative to the remote directory; absolute paths are remote paths. Exception: read loads the files of the listed skills from this computer. They do not exist on the host, so bash cannot run their scripts; use kb there instead of the OKF scripts. GUI Files/Git/Terminal panels are not remote. Use bash for remote search and listing. Cancelling disconnects the client but cannot guarantee that remote processes ended.` };
  });
}
