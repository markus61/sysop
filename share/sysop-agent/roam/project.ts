// Whether a session works in a sysop project, and what its agent is told there.
import { FIND_PROJECT } from "./project-probe.ts";
import { AGENTS, REMOTE } from "./texts.ts";

export interface Project {
	/** The project's folder on the machine. */
	readonly root: string;
	/** What the machine calls itself. */
	readonly host: string;
	/** Whether the project has agent instructions of its own. */
	readonly instructed: boolean;
}

/** Says which project the working folder is in. Prints nothing without one. */
export const PROBE = `${FIND_PROJECT}
[ -n "$dir" ] || exit 0
if [ -f "$dir/AGENTS.md" ]; then own=yes; else own=no; fi
printf 'sysop-project\\n%s\\n%s\\n%s\\n' "$own" "$(uname -n)" "$dir"`;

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
		"in this session by itself while the session is open; if it was closed, it arrives when it is opened again. An answer " +
		"whose last line is exactly the `Needs root:` hand-over gets a \"Run as root…\" button, with which the operator " +
		"confirms and gives the password here instead of in a terminal. It is theirs alone: don't ask for the password.\n\n" +
		"Ask the user with `tools.pi__things__workspace__ask({ question, choices, why })` in a `codemode` script: it shows " +
		"buttons for `choices` (2 to 10; leave them out for a written answer). Mark your recommendation in its choice, if " +
		"you have one. Don't repeat the question or its options as text. Then end your turn: the answer arrives in this " +
		"conversation. Make a widget only for a form or several linked choices. Ask in the chat, with numbered options, " +
		"only if that tool is missing or fails. Never end with `Needs answer:`, which is for the shell. No answer given " +
		"here replaces the operator's confirmation in `sysop-sudo`.";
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
