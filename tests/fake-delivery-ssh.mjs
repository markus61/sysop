// Emulate the SSH transport, but execute the real remote shell commands and
// proxy actual Unix sockets so the delivery test exercises the whole protocol.
import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import { join } from "node:path";

const argv = process.argv.slice(2);
const [target, command] = argv.slice(-2);
appendFileSync(join(process.env.HOME, "ssh-calls"), JSON.stringify(argv) + "\n");
if (target === "offline") {
  console.error("fixture: host unavailable");
  process.exit(255);
}
const env = { ...process.env, HOME: join(process.env.HOME, target) };
const remoteShell = (stdin) => spawn("/bin/sh", ["-c", command], {
  env, stdio: [stdin, "inherit", "inherit"],
});
const forwardIndex = argv.indexOf("-R");
if (forwardIndex === -1) {
  remoteShell("ignore").on("close", (status) => { process.exitCode = status ?? 1; });
} else {
  const [remotePath, localPath] = argv[forwardIndex + 1].split(":");
  const clients = new Set();
  const forward = createServer({ allowHalfOpen: true }, (client) => {
    const upstream = createConnection({ path: localPath, allowHalfOpen: true });
    clients.add(client);
    client.on("close", () => { clients.delete(client); upstream.destroy(); });
    client.on("error", () => upstream.destroy());
    upstream.on("error", () => client.destroy());
    client.pipe(upstream).pipe(client);
  });
  forward.listen(remotePath, () => {
    remoteShell("inherit").on("close", (status) => {
      for (const client of clients) client.destroy();
      forward.close();
      process.exitCode = status ?? 1;
    });
  });
}
