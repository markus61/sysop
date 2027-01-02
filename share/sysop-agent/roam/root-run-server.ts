// `RootRun` on the server: who may run a script as root from Pi Roam, and where. It takes what a terminal on that machine
// takes, Use, and a person: an agent never gets it. Losing Use ends the hold, and with it every further answer.
import {
	allow,
	callerKeyOf,
	constant,
	contribute,
	deny,
	type FacetHost,
	invalid,
	type PiRoamPrincipal,
	untilAborted,
} from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { placeAccess } from "@earendil-works/pi-roam/v1/server/files";
import { NO_PROJECT, PROJECT } from "./kb-search.ts";
import { messages } from "./messages.ts";
import { sysopPlugin } from "./plugin.ts";
import { RootRun, type Run } from "./root-run.ts";
import { RootRuns } from "./root-runs.ts";

const PROJECT_SECONDS = 15;
const NOT_A_PERSON = deny("sysop: only people run root steps");
const NEEDS_USE = deny("sysop: a root step needs Use on the machine", messages.message("rootNeedsUse"));
const USE = allow({});

export function serveRootRun(host: FacetHost<PiRoamPrincipal>): void {
	const runs = new RootRuns();
	contribute(host, sysopPlugin.id("root-runs"), (part) => {
		part.onLive(async (live) => {
			try {
				await untilAborted(live);
			} finally {
				runs.stop();
			}
		});
	});
	host.serve(
		RootRun,
		({ workspace, machine }, principal, _admitted, self) => {
			const things = self.get(Things, {});
			const keep = self.registry(MachineConnections);
			const key = JSON.stringify([callerKeyOf(callerOfPrincipal(principal)), workspace, machine]);
			const shown = self.writable<Run | null>(runs.of(key)?.shown ?? null);
			self.onLive(async (live) => {
				const stop = runs.follow(key, (run) => shown.set(run));
				try {
					await untilAborted(live);
				} finally {
					stop();
				}
			});
			const fail = (name: "unreachable" | "noProject" | "rootNotStarted" | "rootNotAsked", why: string) =>
				invalid("args", `sysop: ${why}`, { message: messages.message(name) });
			const current = () => {
				const run = runs.of(key);
				if (run === undefined) throw fail("rootNotAsked", "no run here");
				return run;
			};
			return {
				run: self.derive([shown], ([run]) => run),
				start: async ({ folder, script }, ctx) => {
					const at = await reachMachine(things, keep.value, workspace, machine, ctx).catch((error: unknown) => {
						ctx.abortSignal?.throwIfAborted();
						throw fail("unreachable", `the machine can't be reached: ${String(error)}`);
					});
					if (at === undefined) throw fail("unreachable", "no such machine here");
					if (at.terminals === undefined) throw fail("rootNotStarted", "the machine has no terminals");
					let output = "";
					const found = await at.env.exec(
						["/bin/sh", "-c", PROJECT, "sysop-root-run"],
						{
							cwd: folder,
							timeout: PROJECT_SECONDS,
							onOutput: (text, _context, { stream }) => {
								if (stream !== "stderr") output += text;
							},
						},
						ctx,
					);
					ctx.abortSignal?.throwIfAborted();
					if (found.ok && found.value.exitCode === NO_PROJECT) throw fail("noProject", "the folder is in no project");
					const project = output.replace(/\n$/, "");
					if (!found.ok || found.value.exitCode !== 0 || !project.startsWith("/"))
						throw fail("rootNotStarted", "the project was not found");
					const scope = `${sysopPlugin.id("root-run")}:${await things.pi({}, ctx)}`;
					return runs.start(key, script, project, { terminals: at.terminals, scope }, ctx);
				},
				confirm: async ({ run, question, answer }) => {
					current().answer(run, question, "confirm", { kind: answer });
					return null;
				},
				password: async ({ run, question, password }) => {
					current().answer(run, question, "password", { kind: "password", password });
					return null;
				},
				dismiss: async ({ run }) => {
					const now = runs.of(key);
					if (now?.shown.run === run) now.dismiss();
					return null;
				},
			};
		},
		{
			admit: (params, principal, self) => {
				const caller = callerOfPrincipal(principal);
				if (caller.kind !== "person") return constant(NOT_A_PERSON);
				return self.derive([placeAccess(params, caller, self)], ([access]) =>
					access.kind === "use" ? USE : access.kind === "read" ? NEEDS_USE : deny(access.denial.text, access.denial.message),
				);
			},
		},
	);
}
