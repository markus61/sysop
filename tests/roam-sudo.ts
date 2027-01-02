// A sysop project whose sysop-sudo is the real one with a fake sudo (tests/sysop-sudo-fixture.py): it asks for a
// password on the terminal as sudo does, takes "right", and runs the script as the test's user.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function rootProject(base: string, root: string): string {
	const bin = join(base, "bin");
	const project = join(base, "root project");
	for (const dir of [bin, join(base, "etc"), join(project, "scripts"), join(project, "bundle/resolutions")])
		mkdirSync(dir, { recursive: true });
	const run = (file: string, text: string) => writeFileSync(file, text, { mode: 0o755 });
	run(join(bin, "fake-sudo"), `#!/bin/bash
for try in 1 2 3; do
	IFS= read -rsp '[sudo: authenticate] Password: ' given </dev/tty 2>/dev/tty || exit 1
	echo >/dev/tty
	[[ $given == right ]] && break
	[[ $try == 3 ]] && exit 1
done
shift 2
runner=$(printf '%s\\n' "$3" | grep -v EUID)
exec /bin/bash -c "$runner" "\${@:4}"
`);
	run(join(bin, "sysop-sudo"), `#!/bin/sh
export FIXTURE_SUDO='${bin}/fake-sudo' FIXTURE_ETC='${base}/etc' SYSOP_STATE_DIR='${base}/state'
exec python3 '${root}/tests/sysop-sudo-fixture.py' "$@"
`);
	for (const name of ["index", "localhost"]) writeFileSync(join(project, `bundle/${name}.md`), "");
	for (const name of ["fix-it", "slow"]) {
		run(join(project, "scripts", name), `#!/bin/bash\n# THE-SCRIPT\n${name === "slow" ? "sleep 3\n" : ""}echo ran >> '${base}/${name}.ran'\n`);
		run(join(project, "scripts", `${name}.undo`), `#!/bin/bash\necho undone >> '${base}/${name}.ran'\n`);
		writeFileSync(join(project, `bundle/resolutions/${name}.md`), "---\ntype: Resolution\nruns: 0\n---\n");
	}
	for (const args of [["init", "-q"], ["config", "user.name", "T"], ["config", "user.email", "t@example.net"], ["commit", "-q", "--allow-empty", "-m", "init"]])
		if (spawnSync("git", args, { cwd: project }).status !== 0) throw new Error(`git ${args[0]}`);
	// Left from a shell that works in another project: the one shown in the dialog counts.
	process.env.OKF_BUNDLE = process.env.SYSOP_SCRIPTS_DIR = join(base, "elsewhere");
	process.env.PATH = `${bin}:${process.env.PATH}`;
	return project;
}
