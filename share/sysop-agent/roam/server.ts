import { allow, type Context, constant, defineFacet, deny, invalid } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { callerOfPrincipal, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { placeAccess } from "@earendil-works/pi-roam/v1/server/files";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { RULES_SWITCHES, RulesKind } from "./contract.ts";
import { factsOf, foundOf, NO_PROJECT, PROJECT, SCAN, typesOf } from "./kb-search.ts";
import { Knowledge } from "./knowledge.ts";
import { messages } from "./messages.ts";
import { sysopPlugin } from "./plugin.ts";

const RulesSwitches = sysopPlugin.thingValue(RulesKind, "switches", switchesValue(RULES_SWITCHES));

const SEARCH_SECONDS = 30;
/** More than any bundle's list; a longer answer is refused, not cut. */
const ANSWER_MAX = 8 * 1024 * 1024;
const NOT_FOUND = 127;

const NOT_A_PERSON = deny("sysop: the knowledge search is for people; agents use kb");
const NEEDS_USE = deny("sysop: searching needs Use on the machine", messages.message("needsUse"));
const USE = allow({});

export default defineFacet((host) => {
	serveToolSwitches(host, RulesKind, RULES_SWITCHES, RulesSwitches);
	// A search runs a program on the machine, so it takes what a terminal there takes: Use, by Pi Roam's own rule.
	// Losing it ends the hold, and with it every further search.
	host.serve(
		Knowledge,
		({ workspace, machine }, _principal, _admitted, self) => {
			const things = self.get(Things, {});
			const keep = self.registry(MachineConnections);
			const fail = (key: "unreachable" | "noKb" | "searchFailed", why: string) =>
				invalid("args", `sysop: ${why}`, { message: messages.message(key) });
			/** Runs `script` in `folder` on the machine and reads its answer by `read`; `undefined` in no project. */
			const run = async <T>(
				script: string,
				folder: string,
				query: readonly string[],
				read: (output: string) => T,
				ctx: Context,
			): Promise<T | undefined> => {
				let at: Awaited<ReturnType<typeof reachMachine>>;
				try {
					at = await reachMachine(things, keep.value, workspace, machine, ctx);
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					throw fail("unreachable", `the machine can't be reached: ${String(error)}`);
				}
				if (at === undefined) throw fail("unreachable", "no such machine here");
				let output = "";
				let errors = "";
				const ran = await at.env.exec(
					["/bin/sh", "-c", script, "sysop-search", ...query],
					{
						cwd: folder,
						timeout: SEARCH_SECONDS,
						onOutput: (text, _context, { stream }) => {
							if (stream === "stderr") errors = (errors + text).slice(-2000);
							else if (output.length <= ANSWER_MAX) output += text;
						},
					},
					ctx,
				);
				ctx.abortSignal?.throwIfAborted();
				if (!ran.ok) throw fail("searchFailed", `kb did not run: ${ran.error.message}`);
				const { exitCode } = ran.value;
				if (exitCode === NO_PROJECT) return undefined;
				if (exitCode === NOT_FOUND) throw fail("noKb", "kb is not installed");
				if (exitCode !== 0 || output.length > ANSWER_MAX)
					throw fail("searchFailed", `kb ended with status ${exitCode}: ${errors}`);
				try {
					return read(output);
				} catch (error) {
					throw fail("searchFailed", String(error));
				}
			};
			return {
				search: async ({ folder, query, types }, ctx) => {
					const found = await run(SCAN, folder, query === "" ? [] : [query], (output) => foundOf(output, types), ctx);
					return found === undefined ? { kind: "no-project" } : { kind: "found", ...found };
				},
				project: async ({ folder }, ctx) =>
					(await run(PROJECT, folder, [], (output) => output.replace(/\n$/, ""), ctx)) ?? null,
				types: async ({ folder }, ctx) => (await run(SCAN, folder, [], typesOf, ctx)) ?? [],
				facts: async ({ folder, path }, ctx) =>
					(await run(SCAN, folder, [], (output) => factsOf(output, path), ctx)) ?? null,
			};
		},
		{
			admit: (params, principal, self) => {
				const caller = callerOfPrincipal(principal);
				if (caller.kind !== "person") return constant(NOT_A_PERSON);
				return self.derive([placeAccess(params, caller, self)], ([access]) =>
					access.kind === "use"
						? USE
						: access.kind === "read"
							? NEEDS_USE
							: deny(access.denial.text, access.denial.message),
				);
			},
		},
	);
});
