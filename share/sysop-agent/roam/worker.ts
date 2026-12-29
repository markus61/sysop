// The sysop plugin on a session's worker:
// - follows sysop-results on every machine the session's conversations work on, and gives each result to the agent;
// - in a sysop project, gives the agent the sysop rules, `$PI_SESSION_ID` in bash, and no terminals to type into;
// - gives agents the long sysop instructions on demand.
// Nothing here names a machine: it goes by where the session works. Programs run through the machine's own
// connection, so every kind of machine works the same way.
import {
	agentTool,
	type Context,
	contribute,
	defineFacet,
	obj,
	oneOf,
	str,
	untilAborted,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { type ConversationKey, conversationKey, type Location } from "@earendil-works/pi-roam/v1/harness";
import {
	type ConversationId,
	defineExtension,
	type ExecutionEnv,
	hook,
	section,
	ToolTask,
	WorkerRuntime,
	withChordHost,
} from "@earendil-works/pi-roam/v1/worker";
import { MachineProcesses } from "@earendil-works/pi-roam/v1/worker/environments";
import {
	answered,
	defineTool,
	HarnessPlugins,
	HeldThings,
	type Holding,
	type OpenHarness,
	SessionHarness,
	shownText,
	switchedTools,
	switchesTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { RULES_SWITCHES, RulesKind } from "./contract.ts";
import { follow } from "./delivery.ts";
import { sysopPlugin } from "./plugin.ts";
import { instructions, PROBE, type Project, parseProbe } from "./project.ts";
import { format } from "./result.ts";
import { TEXTS } from "./texts.ts";

const SECTION = "sysop";
const PROBE_SECONDS = 15;
/** How long "no project here" is believed: `sysop-init` may create one while the session is open. */
const ABSENT_MS = 60000;
/** The terminal tools that could confirm a root step. */
const TERMINAL_INPUT = new Set(["pi__terminals__tools__open", "pi__terminals__tools__send"]);

export default defineFacet((host, self) => {
	switchedTools(self, RulesKind, [readTool()]);
	switchesTools(self, RulesKind, {
		description: "The sysop instructions: root changes, documentation, and the first scan of a machine.",
		names: RULES_SWITCHES,
		seed: "sysop rules",
	});

	contribute(host, sysopPlugin.id("rules-in-project"), (part) => {
		const session = part.registry(WorkerRuntime).value.session;
		const harness = part.registry(SessionHarness);
		const held = part.registry(HeldThings);
		const projects = new Projects();
		const machineAt = (location: Location) => machineOf(held.value, location);
		part.contribute(HarnessPlugins, [
			defineExtension({
				name: sysopPlugin.id("agent"),
				sections: [
					section(SECTION, async ({ env, shown, conversationId }, context) => {
						const kept = shownText(shown, SECTION);
						const location = await harness.value?.location(conversationKey(conversationId), context);
						if (env === undefined || location === undefined) return kept;
						const machine = machineAt(location);
						if (machine === undefined) return kept;
						try {
							const project = await projects.at(location, env, context);
							return project && instructions(project, machine.name, machine.thisDevice);
						} catch {
							context.abortSignal?.throwIfAborted();
							return kept; // The machine is away for a moment: keep the rules the agent has.
						}
					}),
				],
				hooks: [
					hook(ToolTask, {
						beforeTool: async (call, api, context) => {
							const terminal = TERMINAL_INPUT.has(call.name);
							if (!terminal && call.name !== "bash") return undefined;
							let project: Project | undefined;
							try {
								project = await projectOf(harness.value, projects, api.conversationId, context);
							} catch {
								context.abortSignal?.throwIfAborted();
								// Bash fails by itself on a machine that is away.
								return terminal
									? { block: "sysop: could not check whether this is a sysop project." }
									: undefined;
							}
							if (project === undefined) return undefined;
							if (terminal)
								return {
									block: "sysop: agents don't use terminals in a sysop project. Use bash, or hand the root step to the operator.",
								};
							const command = call.arguments.command;
							if (typeof command !== "string") return undefined;
							return {
								arguments: { ...call.arguments, command: `export PI_SESSION_ID=${session}\n${command}` },
							};
						},
					}),
				],
			}),
		]);
	});

	contribute(host, sysopPlugin.id("delivery"), (part) => {
		const runtime = part.registry(WorkerRuntime).value;
		const session = runtime.session;
		const harnesses = part.registry(SessionHarness);
		const starter = part.registry(MachineProcesses);
		const held = part.registry(HeldThings);
		part.onLive(async (live) => {
			// An SSH machine asks the server for its target, which takes the worker's host from the context.
			const ctx = withChordHost(runtime.host, live);
			// By machine: one follower each, however many conversations work there.
			const followers = new Map<string, { location: Location; stop: () => Promise<void> }>();
			const sync = async (open: OpenHarness | undefined, locations: Readonly<Record<ConversationKey, Location>>) => {
				const wanted = new Map(Object.values(locations).map((location) => [location.machine as string, location]));
				const gone = [...followers].filter(([machine]) => open === undefined || !wanted.has(machine));
				for (const [machine] of gone) followers.delete(machine);
				await Promise.all(gone.map(([, follower]) => follower.stop()));
				if (open === undefined) return;
				for (const [machine, location] of wanted) {
					const current = followers.get(machine);
					if (current !== undefined) {
						current.location = location;
						continue;
					}
					const end = new AbortController();
					const follower = { location, stop: async () => {} };
					const done = follow(
						{
							session,
							start: async (argv, onStdout) => {
								const env = await open.env(follower.location, ctx);
								if (env === undefined) throw new Error("the agents can't work on this machine");
								return starter.value.start(env, { argv, onStdout }, ctx);
							},
							deliver: async (result) => {
								const name = machineOf(held.value, follower.location)?.name ?? "unknown";
								await open.submit(
									undefined,
									{
										text: format(result, name),
										// Pi stores a request once, so a result offered again is not added twice.
										requestId: `${sysopPlugin.id("result")}:${result.run_id}`,
										author: { kind: "plugin", plugin: sysopPlugin.name, name: "sysop" },
									},
									ctx,
								);
							},
							report: (message) => console.warn(`sysop: ${message}`),
						},
						end.signal,
					);
					follower.stop = async () => {
						end.abort();
						await done;
					};
					followers.set(machine, follower);
				}
			};
			let stopLocations: (() => Promise<unknown>) | undefined;
			const attach = async (open: OpenHarness | undefined) => {
				await stopLocations?.();
				stopLocations = undefined;
				await sync(undefined, {}); // The followers of an earlier harness deliver into it.
				if (open === undefined) return;
				const watch = await open.locations.watch(ctx);
				stopLocations = () => watch.stop();
				await sync(open, watch.value);
				watch.start(async (call) => {
					if (call.kind === "value") await sync(open, call.value);
				});
			};
			const opened = await harnesses.watch(ctx);
			try {
				opened.start(async () => attach(harnesses.value));
				await attach(harnesses.value);
				await untilAborted(ctx);
			} finally {
				await opened.stop();
				await stopLocations?.();
				await sync(undefined, {});
			}
		});
	});
});

/** The long instructions, which the prompt only names. */
function readTool() {
	return defineTool({
		name: agentTool(RulesKind.name, "read"),
		description:
			"Reads one of the sysop instructions, whole. `sysop-root-change`: before you prepare, change or hand over a " +
			"root step. `sysop-docs`: before you write to `bundle/` or commit. `INIT.md`: to document a new machine.",
		parameters: obj({ name: oneOf("sysop-root-change", "sysop-docs", "INIT.md") }),
		structuredOutputSchema: str(),
		replay: "safe",
		execute: async ({ name }) => answered(TEXTS[name]),
	});
}

/** The machine at `location` as the agents hold it: its name in Roam, and whether it is the one Pi runs on. */
function machineOf(
	holding: Holding | null | undefined,
	location: Location,
): { readonly name: string; readonly thisDevice: boolean } | undefined {
	for (const things of holding?.things.values() ?? []) {
		const found = things.find(({ thing }) => thing === location.machine);
		// Every thing's reference has its name; the type of a holding of any kind doesn't say so.
		const named = found?.ref as { readonly name: { readonly value: string } } | undefined;
		if (found !== undefined && named !== undefined)
			return { name: named.name.value, thisDevice: found.kind === ThisDevice.name };
	}
	return undefined;
}

/** The project conversation `conversation` works in now. */
async function projectOf(
	open: OpenHarness | undefined,
	projects: Projects,
	conversation: ConversationId,
	context: Context,
): Promise<Project | undefined> {
	const location = await open?.location(conversationKey(conversation), context);
	if (open === undefined || location === undefined) return undefined;
	const known = projects.known(location);
	if (known !== undefined) return known.project;
	const env = await open.env(location, context);
	return env === undefined ? undefined : projects.at(location, env, context);
}

/** The projects found, by machine and folder, for as long as the worker runs. */
class Projects {
	readonly #found = new Map<string, { readonly project: Project | undefined; readonly at: number }>();

	/** What was found at `location`, unless it has to be looked up (again). */
	known(location: Location): { readonly project: Project | undefined } | undefined {
		const found = this.#found.get(keyOf(location));
		return found?.project !== undefined || (found && Date.now() - found.at < ABSENT_MS) ? found : undefined;
	}

	async at(location: Location, env: ExecutionEnv, context: Context): Promise<Project | undefined> {
		const known = this.known(location);
		if (known !== undefined) return known.project;
		let output = "";
		const collect = (text: string) => {
			output += text;
		};
		const options = { timeout: PROBE_SECONDS, onOutput: collect };
		const ran = await env.exec(["/bin/sh", "-c", PROBE], options, context);
		if (!ran.ok) throw ran.error;
		if (ran.value.exitCode !== 0) throw new Error("sysop: could not look for a project");
		const project = parseProbe(output);
		this.#found.set(keyOf(location), { project, at: Date.now() });
		return project;
	}
}

const keyOf = ({ machine, folder }: Location) => `${machine}\n${folder}`;
