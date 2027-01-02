// sysop-sudo's side of a terminal: what it asks, and the answers. No model and no guess about words: sysop-sudo's own
// question is one fixed line, and after a yes everything else it prints is whole lines (the script's output goes to its
// log), so a line left open is what sudo, by the machine's own sign-in rules, asks the person.
import { clean } from "./result.ts";

/** The terminal as used here (pi-env's `RemoteTerminal`). */
export interface Keys {
	write(data: string): void;
}

export type Asked =
	/** sysop-sudo asks whether to run the script. `text`: its summary; after Show script, the script and changes. */
	| { readonly kind: "confirm"; readonly text: string }
	/** sudo asks for something, the password as a rule. */
	| { readonly kind: "password"; readonly text: string };

const QUESTION = /^Execute as root on .+\? \[y\/N\] $/;
const HINT = "Enter d to show the pinned script and changes.";
/** How long a line stays open before it counts as a question: its rest may be on its way. */
const SETTLE_MS = 100;
const OWN = "sysop-sudo:";

export class RootTerminal {
	readonly #decoder = new TextDecoder();
	readonly #changed: () => void;
	/** What came since the last answer; until `#echoed`, its first line is that answer's echo (or a password's stars). */
	#text = "";
	#echoed = true;
	#confirmed = false;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#asked: Asked | undefined;

	/** `changed`: the question did. */
	constructor(changed: () => void) {
		this.#changed = changed;
	}

	readonly onData = (bytes: Uint8Array): void => {
		this.#text += this.#decoder.decode(bytes, { stream: true });
		if (this.#timer !== undefined) clearTimeout(this.#timer);
		this.#timer = setTimeout(() => {
			this.#asked = this.#question();
			this.#changed();
		}, SETTLE_MS);
	};

	/** What it waits for now. */
	get asked(): Asked | undefined {
		return this.#asked;
	}

	/** Whether the person said yes: from then on only sudo's refusal keeps the script from running. */
	get confirmed(): boolean {
		return this.#confirmed;
	}

	/** What it printed since the last answer. */
	get said(): string {
		return this.#lines().join("\n").trim();
	}

	/** Answers the question asked. */
	answer(keys: Keys, answer: { readonly kind: "yes" | "no" | "show" } | { readonly kind: "password"; readonly password: string }): void {
		if (answer.kind === "yes") this.#confirmed = true;
		const typed = answer.kind === "password" ? answer.password : { yes: "y", no: "n", show: "d" }[answer.kind];
		this.#text = "";
		this.#echoed = false;
		this.#asked = undefined;
		keys.write(`${typed}\n`);
	}

	/** Gives up at a question, so nothing runs; `false` where nothing is asked. */
	dismiss(keys: Keys): boolean {
		const line = this.#lines().at(-1)!;
		if (line === "" || line.startsWith(OWN)) return false;
		// At sudo's question Ctrl-C ends sudo alone; sysop-sudo then records that the script never started.
		if (QUESTION.test(line)) this.answer(keys, { kind: "no" });
		else {
			this.#asked = undefined;
			this.#text = "";
			keys.write("\u0003");
		}
		return true;
	}

	end(): void {
		if (this.#timer !== undefined) clearTimeout(this.#timer);
		this.#asked = undefined;
	}

	#lines(): string[] {
		// biome-ignore lint/suspicious/noControlCharactersInRegex: a terminal's own control sequences.
		const lines = clean(this.#text.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "").replace(/[\r\u0007]/g, "")).split("\n");
		return this.#echoed ? lines : lines.length > 1 ? lines.slice(1) : [""];
	}

	#question(): Asked | undefined {
		const lines = this.#lines();
		const line = lines.pop()!;
		if (line === "" || line.startsWith(OWN)) return undefined;
		if (this.#confirmed) return { kind: "password", text: [...lines, line].join("\n").trim() };
		if (!QUESTION.test(line)) return undefined;
		if (lines.at(-1) === HINT) lines.pop();
		return { kind: "confirm", text: lines.join("\n").trim() };
	}
}
