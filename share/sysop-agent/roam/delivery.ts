// Follows `sysop-results --follow <session>` on one machine and hands each result over.
//
// A result stays in the outbox of the machine that ran the script until `deliver` has stored it in the session, so a
// lost connection, a closed session or a restart loses nothing: it is offered again. `deliver` must therefore accept
// the same result twice.
import { check, type Result } from "./result.ts";

export interface Program {
	write(data: string): void;
	closeStdin(): void;
	close(): void;
	readonly exited: Promise<number>;
}

export interface FollowOptions {
	readonly session: string;
	/** Starts a program on the machine; rejects when the machine or the program is not there. */
	start(argv: readonly string[], onStdout: (bytes: Uint8Array) => void, signal: AbortSignal): Promise<Program>;
	/** Resolves once the result is stored in the session. */
	deliver(result: Result): Promise<void>;
	report(message: string): void;
	readonly pause?: { readonly first: number; readonly last: number };
}

const LINE_LIMIT = 262144;
// The host lets go of the session when it hears nothing for a minute.
const PING_MS = 15000;
const IDLE_SECONDS = 60;

/** Follows until `signal` aborts, connecting again after each end. Machines without sysop are asked again rarely. */
export async function follow(options: FollowOptions, signal: AbortSignal): Promise<void> {
	const { first, last } = options.pause ?? { first: 1000, last: 300000 };
	let pause = first;
	let reported: string | undefined;
	while (!signal.aborted) {
		const { answered, problem } = await connect(options, signal);
		if (answered) pause = first;
		// A machine that is away or has no sysop is normal: say it once, not at every attempt.
		if (problem !== undefined && problem !== reported && !signal.aborted) options.report(`not following: ${problem}`);
		reported = problem;
		if (signal.aborted) return;
		await sleep(pause, signal);
		pause = Math.min(pause * 2, last);
	}
}

/** One connection; resolves when it ended: whether sysop-results answered, else why not. */
async function connect(
	options: FollowOptions,
	signal: AbortSignal,
): Promise<{ readonly answered: boolean; readonly problem?: string }> {
	const { session, start, deliver, report } = options;
	const decoder = new TextDecoder();
	let program: Program | undefined;
	let answered = false;
	let ended = false;
	let buffer = "";
	let work = Promise.resolve();
	let problem: string | undefined;

	const stop = () => {
		ended = true;
		program?.closeStdin();
		program?.close();
	};
	const take = async (line: string) => {
		if (ended) return;
		const message = JSON.parse(line);
		if (message.type === "hello") {
			if (message.protocol !== 1) throw new Error("unsupported sysop-results version; update sysop on both sides");
			answered = true;
		} else if (message.type === "result") {
			let result: Result;
			try {
				result = check(message.event, session);
			} catch (error) {
				report(`a result was not delivered: ${words(error)}`);
				return;
			}
			await deliver(result);
			if (!ended) program?.write(`${JSON.stringify({ ack: result.run_id })}\n`);
		}
	};
	const receive = (bytes: Uint8Array) => {
		const lines = (buffer + decoder.decode(bytes, { stream: true })).split("\n");
		buffer = lines.pop()!;
		if (buffer.length > LINE_LIMIT) {
			report("a line from sysop-results is too long");
			buffer = "";
			stop();
			return;
		}
		// In order, and a failed one ends the connection: the next one offers it again.
		for (const line of lines) {
			work = work
				.then(() => take(line))
				.catch((error) => {
					if (!ended) report(`delivery interrupted: ${words(error)}`);
					stop();
				});
		}
	};

	signal.addEventListener("abort", stop, { once: true });
	let ping: ReturnType<typeof setInterval> | undefined;
	try {
		const argv = ["sysop-results", "--follow", session, "--idle-exit", String(IDLE_SECONDS)];
		program = await start(argv, receive, signal);
		if (ended || signal.aborted) stop();
		ping = setInterval(() => program?.write('{"ping":true}\n'), PING_MS);
		problem = `sysop-results ended with status ${await program.exited}`;
	} catch (error) {
		problem = words(error);
	} finally {
		clearInterval(ping);
		signal.removeEventListener("abort", stop);
		await work;
		ended = true;
	}
	return answered || problem === undefined ? { answered } : { answered, problem };
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		const done = () => {
			clearTimeout(timer);
			signal.removeEventListener("abort", done);
			resolve();
		};
		const timer = setTimeout(done, ms);
		signal.addEventListener("abort", done, { once: true });
	});
}

const words = (error: unknown) => (error instanceof Error ? error.message : String(error));
