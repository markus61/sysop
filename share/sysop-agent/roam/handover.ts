// The hand-over line an agent ends its answer with, `Needs root: sysop-sudo <script-name>`, read strictly. The line is a
// model's text, so nothing of it is ever run: it only names a script of the project, and `root-runs.ts` makes the
// command. A line that says anything else gives no button; the operator still has it for a terminal.

export type Handover = {
	/** The SSH destination it names; none: the machine the agent works on. */
	readonly destination: string | undefined;
	/** The project it names; none: the one the agent works in. */
	readonly project: string | undefined;
	/** The script to apply; `null`: undo the last apply. */
	readonly script: string | null;
};

/** A script's name, as sysop-sudo takes it. */
export const SCRIPT_NAME = "^(?!.*\\.undo$)[A-Za-z0-9_][A-Za-z0-9_.-]{0,254}$";
const SCRIPT = new RegExp(SCRIPT_NAME);
const DESTINATION = /^[A-Za-z0-9_][A-Za-z0-9_.@-]*$/;
const WORD = /(?:[^\s'"\\]|\\.|'[^']*'|"[^"$`\\]*")+/g;

/** The hand-over `markdown` ends with. */
export function handoverOf(markdown: string): Handover | undefined {
	const lines = markdown.split("\n").map((line) => line.trim()).filter((line) => line !== "" && !/^(```|~~~)/.test(line));
	const found = /^[*_`]*Needs root:[*_`]*\s*(.*)$/.exec(lines.at(-1) ?? "");
	if (found === null) return undefined;
	const command = found[1]!.replace(/^[*_`]+|[*_`]+$/g, "");
	if (command.replace(WORD, "").trim() !== "") return undefined;
	const words = (command.match(WORD) ?? []).map((word) =>
		word.replace(/\\(.)|'([^']*)'|"([^"]*)"/g, (_all, escaped, single, double) => escaped ?? single ?? double),
	);
	let destination: string | undefined;
	if (words[0] === "ssh") {
		if (words[1] !== "-t" || !DESTINATION.test(words[2] ?? "")) return undefined;
		destination = words[2];
		words.splice(0, 3);
	}
	if (words.shift() !== "sysop-sudo") return undefined;
	let project: string | undefined;
	if (words[0] === "--sysop-path") {
		project = words[1];
		words.splice(0, 2);
	}
	const [what] = words;
	if (words.length !== 1 || what === undefined || (what !== "--undo" && !SCRIPT.test(what))) return undefined;
	return { destination, project, script: what === "--undo" ? null : what };
}

/** Whether `handover` is for the project in `root` on the machine Pi Roam calls `machine`: never run it elsewhere. */
export function isFor(handover: Handover, root: string, machine: string, thisDevice: boolean): boolean {
	const { destination, project } = handover;
	if (project !== undefined && project.replace(/(.)\/+$/, "$1") !== root) return false;
	if (destination === undefined) return true;
	// The plugin's own hand-over names the machine as Pi Roam does, where that can be a destination (`project.ts`).
	return !thisDevice && (!DESTINATION.test(machine) || destination === machine);
}
