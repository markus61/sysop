// Whether a session works in a sysop project, and what its agent is told there.
import { AGENTS, REMOTE } from "./texts.ts";

export interface Project {
	/** The project's folder on the machine. */
	readonly root: string;
	/** What the machine calls itself. */
	readonly host: string;
	/** Whether the project has agent instructions of its own. */
	readonly instructed: boolean;
}

/** Looks for a project in the working folder and the ones above it. Prints nothing without one. */
export const PROBE = `
dir=$(pwd -P) || exit 1
while :; do
	if [ -f "$dir/bundle/index.md" ] && [ -f "$dir/bundle/localhost.md" ] && [ -d "$dir/scripts" ]; then
		if [ -f "$dir/AGENTS.md" ]; then own=yes; else own=no; fi
		printf 'sysop-project\\n%s\\n%s\\n%s\\n' "$own" "$(uname -n)" "$dir"
		exit 0
	fi
	[ "$dir" = / ] && exit 0
	dir=$(dirname "$dir")
done`;

export function parseProbe(output: string): Project | undefined {
	const [mark, own, host, root] = output.split("\n");
	if (mark !== "sysop-project" || !host || !root?.startsWith("/")) return undefined;
	return { root, host, instructed: own === "yes" };
}

const quote = (text: string) => (/^[A-Za-z0-9_./@:+-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);

/** An SSH destination made from Roam's name of the machine (`user@host` unless renamed), else the host's own name. */
const destination = (machine: string, host: string) =>
	/^[A-Za-z0-9_][A-Za-z0-9_.@-]*$/.test(machine) ? machine : host;

/**
 * The rules for a session in `project`. On another machine they always come from here: a host has no agent
 * instructions, and ones left there may be old. On this device the project's own AGENTS.md is enough.
 */
export function instructions(project: Project, machine: string, thisDevice: boolean): string {
	const common =
		`sysop runs in Pi Roam here. \`$PI_SESSION_ID\` is set in your bash tool. Terminal tools can't open or type into ` +
		"a terminal in this session: root steps are confirmed by the operator alone. The result of a root step arrives " +
		"in this session by itself while the session is open; if it was closed, it arrives when it is opened again.";
	if (thisDevice && project.instructed) return common;
	const target = thisDevice
		? `Needs root: sysop-sudo --sysop-path ${quote(project.root)} <script-name>`
		: `Needs root: ssh -t ${destination(machine, project.host)} sysop-sudo --sysop-path ${quote(project.root)} <script-name>`;
	const intro = REMOTE.replaceAll("@HOST@", () => project.host)
		.replaceAll("@MACHINE@", () => machine)
		.replaceAll("@PATH@", () => project.root)
		.replaceAll("@HANDOVER@", () => target);
	const start = AGENTS.indexOf("# Local System Administration Project\n");
	const end = AGENTS.indexOf("## Context first\n");
	return `${AGENTS.slice(0, start)}${intro}\n${common}\n\n${AGENTS.slice(end)}`.trim();
}
