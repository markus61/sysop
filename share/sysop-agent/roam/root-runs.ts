// The root runs of this Pi, in the server's memory: sysop-sudo in a kept terminal of its machine, one run per person and
// machine at a place. Kept, so a lost connection or a restart of Pi ends no script halfway; sysop-sudo records the run and
// queues its result for the session as always. Nobody is left to answer then, so the next start gives up what still asks.
import { type Context, invalid, uuidv7 } from "@earendil-works/pi-roam/v1";
import type { RemoteTerminal } from "@earendil-works/pi-roam/v1/server";
import type { KeptTerminals } from "@earendil-works/pi-roam/v1/server/environments";
import { messages } from "./messages.ts";
import { type Run, TEXT_MAX } from "./root-run.ts";
import { type Asked, RootTerminal } from "./root-terminal.ts";

/** How long a question waits for the person: an open one keeps other root runs out. */
const ANSWER_MS = 10 * 60_000;
/** How long a terminal left over may take to say what it asks, and to end once given up. */
const LEFT_OVER_MS = 400;
const GIVE_UP_MS = 3000;

/** The project shown is the one used: these would put another bundle or other scripts in its place. */
const PROJECT_ONLY = ["/usr/bin/env", "-u", "OKF_BUNDLE", "-u", "SYSOP_SCRIPTS_DIR", "-u", "SYSOP_SCRIPTS_REPO"];

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

class RootRunning {
	readonly #shell: RootTerminal;
	readonly #listeners = new Set<() => void>();
	#keys: RemoteTerminal | undefined;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#dismissed = false;
	#asked: Asked | undefined;
	shown: Run;

	constructor(project: string, script: string | null) {
		this.shown = {
			run: uuidv7(), project, script, phase: "working", question: 0, confirmed: false, summary: "", review: null,
			cut: false, again: false, text: "", status: null,
		};
		this.#shell = new RootTerminal(() => this.#follow());
	}

	get over(): boolean {
		return this.shown.phase === "ended" || this.shown.phase === "lost";
	}

	watch(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => void this.#listeners.delete(listener);
	}

	async open(terminals: KeptTerminals, scope: string): Promise<void> {
		const { run, project, script } = this.shown;
		const keys = await terminals.open({
			cwd: project,
			argv: [...PROJECT_ONLY, "sysop-sudo", "--sysop-path", project, script ?? "--undo"],
			env: { TERM: "dumb" },
			cols: 200,
			rows: 50,
			keep: { scope, tag: { run } },
			onData: this.#shell.onData,
		});
		this.#keys = keys;
		void keys.exited.then(
			(status) => {
				this.#end({ phase: "ended", status, text: this.#shell.said });
				// Its output is kept until then. A machine that is away forgets it at the next start.
				if (keys.kept !== undefined) terminals.close(scope, keys.kept).catch(() => {});
			},
			() => this.#end({ phase: "lost", text: "" }),
		);
		this.#follow();
	}

	failed(): void {
		this.#end({ phase: "ended", status: null, text: "" });
	}

	/** Answers question `question`, if it is the one asked now: a second press answers nothing. */
	answer(run: string, question: number, kind: Asked["kind"], answer: Parameters<RootTerminal["answer"]>[1]): void {
		const now = this.shown;
		if (now.run !== run || now.question !== question || now.phase !== kind || this.#keys === undefined)
			throw invalid("args", "sysop: that question is not asked any more", { message: messages.message("rootNotAsked") });
		this.#shell.answer(this.#keys, answer);
		this.#settle();
		this.#show({ phase: "working", confirmed: this.#shell.confirmed, text: "" });
	}

	/** Gives up at the question asked, or at the first one to come before a yes. */
	dismiss(): void {
		if (this.over || (this.#shell.confirmed && this.shown.phase !== "password")) return;
		this.#dismissed = true;
		if (this.#keys === undefined || !this.#shell.dismiss(this.#keys)) return;
		this.#settle();
		this.#show({ phase: "working", text: "" });
	}

	/** Pi lets go: a question is given up, a script runs on. */
	release(): void {
		this.dismiss();
		this.#settle();
		this.#shell.end();
		this.#listeners.clear();
		this.#keys?.detach();
	}

	#follow(): void {
		const asked = this.#shell.asked;
		if (asked === undefined || asked === this.#asked || this.#keys === undefined || this.over) return;
		const again = asked.kind === "password" && this.#asked?.kind === "password";
		this.#asked = asked;
		if (this.#dismissed) return this.dismiss();
		this.#settle();
		this.#timer = setTimeout(() => this.dismiss(), ANSWER_MS);
		const question = this.shown.question + 1;
		if (asked.kind === "password") this.#show({ phase: "password", question, again, text: asked.text });
		else if (this.shown.summary === "") this.#show({ phase: "confirm", question, summary: asked.text.slice(0, TEXT_MAX) });
		else
			this.#show({
				phase: "confirm", question, review: asked.text.slice(0, TEXT_MAX), cut: asked.text.length > TEXT_MAX,
			});
	}

	#settle(): void {
		if (this.#timer !== undefined) clearTimeout(this.#timer);
		this.#timer = undefined;
	}

	#end(change: Partial<Run>): void {
		if (this.over) return;
		this.#settle();
		this.#shell.end();
		this.#show(change);
	}

	#show(change: Partial<Run>): void {
		this.shown = { ...this.shown, ...change };
		for (const listener of this.#listeners) listener();
	}
}

export class RootRuns {
	readonly #runs = new Map<string, RootRunning>();
	readonly #watchers = new Map<string, Set<() => void>>();

	/** The run of `key`, now and at each change. */
	follow(key: string, show: (run: Run | null) => void): () => void {
		const tell = () => show(this.#runs.get(key)?.shown ?? null);
		const all = this.#watchers.get(key) ?? new Set();
		this.#watchers.set(key, all.add(tell));
		tell();
		return () => {
			all.delete(tell);
			if (all.size === 0 && this.#watchers.get(key) === all) this.#watchers.delete(key);
		};
	}

	of(key: string): RootRunning | undefined {
		return this.#runs.get(key);
	}

	/** Starts a run for `key`, unless one is not over; `open` has what it takes, once its project is known. */
	async start(
		key: string,
		script: string | null,
		project: string,
		{ terminals, scope }: { readonly terminals: KeptTerminals; readonly scope: string },
		context: Context,
	): Promise<string> {
		const current = this.#runs.get(key);
		if (current !== undefined && !current.over) return current.shown.run;
		const run = new RootRunning(project, script);
		this.#runs.set(key, run);
		const tell = () => {
			for (const watcher of this.#watchers.get(key) ?? []) watcher();
		};
		run.watch(tell);
		tell();
		try {
			await this.#clear(terminals, scope);
			context.abortSignal?.throwIfAborted();
			await run.open(terminals, scope);
		} catch (error) {
			run.failed();
			context.abortSignal?.throwIfAborted();
			throw invalid("args", `sysop: sysop-sudo did not start: ${String(error)}`, {
				message: messages.message("rootNotStarted"),
			});
		}
		return run.shown.run;
	}

	stop(): void {
		for (const run of this.#runs.values()) run.release();
		this.#runs.clear();
		this.#watchers.clear();
	}

	/** Gives up the questions of terminals an earlier life of this Pi left, and forgets those that ended. */
	async #clear(terminals: KeptTerminals, scope: string): Promise<void> {
		const known = new Set([...this.#runs.values()].filter(({ over }) => !over).map(({ shown }) => shown.run));
		for (const { id, tag } of await terminals.list(scope)) {
			if (known.has((tag as { run?: string } | null)?.run ?? "")) continue;
			const shell = new RootTerminal(() => {});
			const keys = await terminals.attach({ scope, id, onData: shell.onData }).catch(() => undefined);
			if (keys === undefined) continue; // gone meanwhile
			const ended = keys.exited.then(() => true, () => false);
			const over = (ms: number) => Promise.race([ended, pause(ms).then(() => false)]);
			if ((await over(LEFT_OVER_MS)) || (shell.dismiss(keys) && (await over(GIVE_UP_MS))))
				await terminals.close(scope, id).catch(() => {});
			else keys.detach();
			shell.end();
		}
	}
}
