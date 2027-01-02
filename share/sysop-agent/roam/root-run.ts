// Running a handed-over script as root, for every facet: the machine's own sysop-sudo in a terminal nobody sees, its
// question and sudo's answered by a person in a dialog. For people alone: no agent gets this object.
import { bool, int, method, nul, obj, oneOf, Server, type Static, str, union, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { SCRIPT_NAME } from "./handover.ts";
import { sysopPlugin } from "./plugin.ts";

/** The longest text shown; a longer script is read in a terminal. */
export const TEXT_MAX = 1_000_000;

export const Run = obj({
	run: str(),
	project: str(),
	/** `null`: the undo of the last apply. */
	script: union([str(), nul()]),
	/**
	 * `working`: sysop-sudo prepares, or the script runs. `confirm` and `password`: it waits for the person. `lost`: the
	 * machine's connection ended; a script that runs goes on.
	 */
	phase: oneOf("working", "confirm", "password", "ended", "lost"),
	/** Counts the questions: an answer names the one it is for. */
	question: int(),
	/** Whether the person said yes. */
	confirmed: bool(),
	/** What sysop-sudo said before its first question: machine, script, hash, undo, commits. */
	summary: str(),
	/** The script and its changes, once asked for. */
	review: union([str(), nul()]),
	/** `review` is cut at `TEXT_MAX`. */
	cut: bool(),
	/** sudo asks once more: the last answer was refused, or it needs another one. */
	again: bool(),
	/** What sudo asks, or sysop-sudo's last words. */
	text: str(),
	/** sysop-sudo's exit status, the script's own if that ran. */
	status: union([int(), nul()]),
});
export type Run = Static<typeof Run>;

const At = { run: str({ max: 64 }), question: int() };

/** The person's own run on `machine`, asked for in `workspace`. */
export const RootRun = sysopPlugin.remote("root-run", {
	version: 1,
	params: { workspace: WorkspaceId, machine: MachineId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { run: union([Run, nul()]) },
	methods: {
		/** Starts sysop-sudo for the project around `folder`, up to its question; a run not ended yet is answered instead. */
		start: method(
			obj({ folder: str({ min: 1, max: 4096 }), script: union([str({ pattern: SCRIPT_NAME }), nul()]) }),
			str(),
		),
		/** Answers sysop-sudo's question. */
		confirm: method(obj({ ...At, answer: oneOf("yes", "no", "show") })),
		/** Answers sudo's. Written to the terminal, kept nowhere. */
		password: method(obj({ ...At, password: str({ min: 1, max: 1024, pattern: "^[^\\x00-\\x1f\\x7f]+$" }) })),
		/** Gives up: nothing runs, unless it runs already. */
		dismiss: method(obj({ run: At.run })),
	},
});
