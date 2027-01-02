// The Pi Roam plugin in a real session worker on Pi Roam's own test server, with the real sysop-results and a scripted
// model. Needs Pi Roam's packages; tests/roam.sh explains how to run it.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type FolderPath, type ThingId, until } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { Connection, OneThing, piEnvDaemons } from "@earendil-works/pi-roam/v1/server";
import { keptTerminals } from "@earendil-works/pi-roam/v1/server/environments";
import {
	builtInPlugin,
	owner,
	type PagePerson,
	person,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";

import { Knowledge, type Pick } from "./plugin/knowledge.ts";
import { RootRun, type Run } from "./plugin/root-run.ts";
import { RootRuns } from "./plugin/root-runs.ts";
import { rootProject } from "./roam-sudo.ts";

const PLUGIN = process.env.SYSOP_ROAM_PLUGIN!;
const home = mkdtempSync(join(tmpdir(), "sysop-roam-"));
const project = join(home, "project");
const outbox = join(home, ".sysop/outbox");
let t: TestServer;
let h: TestHarness;
let machine: ThingId;
let rooted: string;

const saw: string[] = [];
/** The model's next answer, recording the messages it was sent. */
const say = (text: string) => (request: unknown) => {
	saw.push(JSON.stringify(request));
	return fauxAssistantMessage([fauxText(text)]);
};
const script = (code: string) => fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" });
const wait = async (condition: () => boolean, what: string) => {
	for (let i = 0; !condition(); i++) {
		if (i > 1500) assert.fail(`timed out: ${what}`);
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};
function queue(run: string, session: string, output: string) {
	const event = {
		version: 2, run_id: run, session_id: session, project, machine: "fixture", action: "apply", script: "fix-it",
		commit: "a".repeat(40), started: true, exit_status: 0, run_count: 1, log: "/srv/run.log", output, truncated: false,
	};
	writeFileSync(join(home, run), JSON.stringify(event), { mode: 0o600 });
	renameSync(join(home, run), join(outbox, `${run}.json`));
}

function concept(name: string, title: string, text: string) {
	const frontmatter = `type: Finding\ntitle: ${JSON.stringify(title)}\nstatus: stable`;
	writeFileSync(join(project, `bundle/${name}.md`), `---\n${frontmatter}\n---\n\n${text}\n`);
}
/** The names `who` finds for `query` in `folder`. */
const search = (who: PagePerson, query: string, folder = join(project, "scripts"), picks: Pick[] = []) =>
	t.host.root(
		async (ctx) => {
			const knowledge = await ctx.get(Knowledge, { workspace: h.workspace, machine: machine as MachineId });
			const found = await knowledge.search({ folder, query, picks }, ctx);
			return found.kind === "found" ? found.concepts.map(({ title }) => title) : found.kind;
		},
		context,
		{ principal: who },
	);

before(async () => {
	process.env.HOME = home;
	mkdirSync(outbox, { recursive: true, mode: 0o700 });
	chmodSync(join(home, ".sysop"), 0o700);
	chmodSync(outbox, 0o700);
	mkdirSync(join(project, "bundle"), { recursive: true });
	mkdirSync(join(project, "scripts"));
	writeFileSync(join(project, "bundle/index.md"), "");
	writeFileSync(join(project, "bundle/localhost.md"), "");
	concept("swap", "Swap isn't configured", "Neither a disk nor zram.");
	concept("odd", "Prices", "It costs $(touch pwned) and --json.");
	rooted = rootProject(home, process.env.SYSOP_ROOT!);
	t = await testServer({ plugins: [PLUGIN, TEST_MODEL_PROVIDER] }, context);
	machine = await t.host.root(
		async (ctx) => until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, (id) => id !== "", ctx),
		context,
	);
	h = await testHarness(
		t,
		{
			plugins: [PLUGIN, builtInPlugin("environments"), builtInPlugin("tools"), builtInPlugin("terminals")],
			location: { machine, folder: join(project, "scripts") as FolderPath } as never,
		},
		context,
	);
});
after(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
		rmSync(home, { recursive: true, force: true });
	}
});

it("gives the rules, the session ID, the instructions, and no terminal", async () => {
	h.respond([
		fauxAssistantMessage([fauxToolCall("bash", { command: "echo id=$PI_SESSION_ID" })], { stopReason: "toolUse" }),
		script('return (await tools.sysop__roam__rules__read({ name: "sysop-root-change" })).length'),
		script('return await tools.pi__terminals__tools__open({ command: "sysop-sudo fix-it" })'),
		say("Done."),
	]);
	assert.equal((await h.ask("Look around.", context)).status, "done");
	const rules = h.sections().get("sysop")!;
	assert.match(rules, /^<sysop>/);
	assert.match(rules, /## Root privileges/);
	assert.match(rules, /## Asking the user/);
	assert.match(rules, /Ask the user with `tools\.pi__things__workspace__ask\(/);
	assert.doesNotMatch(rules, /sysop --answer/);
	assert.ok(rules.includes(`sysop-sudo --sysop-path ${project} <script-name>`));
	assert.doesNotMatch(rules, /@[A-Z]+@/);
	const [bash, skill, terminal] = h.results();
	assert.match(bash!.text, new RegExp(`id=${h.session}`));
	assert.match(skill!.text, /\d{4}/);
	assert.match(terminal!.text, /agents don't use terminals in a sysop project/);
});

it("names a tool for questions that Pi Roam has", async () => {
	h.respond([
		script('return (await tools.pi__things__workspace__ask({ question: "Which?", choices: ["Red", "Blue"], why: "To know." })).status'),
		say("Asked."),
	]);
	assert.equal((await h.ask("Ask me.", context)).status, "done");
	assert.match(h.results().at(-1)!.text, /open/);
});

it("brings a result into the session once, and only then removes it", async () => {
	h.respond([say("Read it.")]);
	queue("run-1", h.session, "it works\n\u001b[31mred");
	await wait(() => !existsSync(join(outbox, "run-1.json")), "the result leaves the outbox");
	await wait(() => saw.some((request) => request.includes("Run: run-1")), "the agent reads the result");
	const request = saw.find((text) => text.includes("Run: run-1"))!;
	assert.match(request, /\| it works/);
	assert.doesNotMatch(request, /\\u001b/);
	// The same run offered again, as after a lost acknowledgement: acknowledged, not told twice.
	queue("run-1", h.session, "it works\n\u001b[31mred");
	await wait(() => !existsSync(join(outbox, "run-1.json")), "the repeated result leaves the outbox");
	h.respond([say("Fine.")]);
	await h.ask("Anything new?", context);
	assert.equal(saw.at(-1)!.split("Run: run-1").length, 2);
});

it("leaves other sessions' results, and delivers after a restart what came meanwhile", async () => {
	queue("run-2", "another-session", "not yours");
	h.respond([say("After the restart.")]);
	const restarted = h.restart(context);
	queue("run-3", h.session, "while away");
	await restarted;
	await wait(() => !existsSync(join(outbox, "run-3.json")), "the result is delivered by the next worker");
	assert.ok(existsSync(join(outbox, "run-2.json")));
	assert.deepEqual(h.errors, []);
});

it("searches the bundle with the machine's kb, for people who may use the machine", async () => {
	const me = await owner(t, context);
	assert.deepEqual(await search(me, "ZRAM"), ["Swap isn't configured"]);
	assert.deepEqual(await search(me, "no such text"), []);
	// The text is only ever searched for: no shell and no option of kb reads it.
	assert.deepEqual(await search(me, "$(touch pwned)"), ["Prices"]);
	assert.deepEqual(await search(me, "--json"), ["Prices"]);
	assert.deepEqual(await search(me, "isn't"), ["Swap isn't configured"]);
	assert.ok(!existsSync(join(project, "pwned")) && !existsSync(join(project, "scripts/pwned")));
	assert.equal(await search(me, "swap", home), "no-project");
	const editor = await person(t, { name: "Eda", in: [h.workspace], role: "editor" }, context);
	assert.deepEqual(await search(editor, "zram"), ["Swap isn't configured"]);
	const watcher = await person(t, { name: "Vic", in: [h.workspace], role: "participant" }, context);
	await assert.rejects(search(watcher, "zram"), /needs Use on the machine/);
	const stranger = await person(t, { name: "Sam" }, context);
	await assert.rejects(search(stranger, "zram"));
});

it("keeps a search to the types picked, all of them when none is", async () => {
	const page = (name: string, type: string) =>
		writeFileSync(join(project, `bundle/${name}.md`), `---\ntype: ${type}\ntitle: ${name}\n---\n\npicky\n`);
	page("one", "Runbook");
	page("two", "Inventory");
	page("three", "Finding");
	const me = await owner(t, context);
	const picky = async (types: string[], query = "picky") =>
		((await search(me, query, project, types.map((type) => ({ type })))) as string[]).sort();
	assert.deepEqual(await picky([]), ["one", "three", "two"]);
	assert.deepEqual(await picky(["Runbook", "Inventory"]), ["one", "two"]);
	assert.deepEqual(await picky(["Runbook"], ""), ["one"], "types alone list all of theirs");
	assert.deepEqual(await picky(["Runbook"], "zram"), []);
	assert.deepEqual(await picky(["--json"]), []);
	// Findings by state, together with other types: each pick adds its own.
	const tagged = (name: string, type: string, tags: string) =>
		writeFileSync(join(project, `bundle/${name}.md`), `---\ntype: ${type}\ntitle: ${name}\ntags: ${tags}\n---\n\nstately\n`);
	tagged("leak", "Finding", "[finding, open, high]");
	tagged("dust", "Finding", "[finding, Accepted, low]");
	tagged("fixed", "Finding", "[finding, resolved, low]");
	tagged("decoy", "Inventory", "[open]");
	const stately = async (...picks: Pick[]) => ((await search(me, "stately", project, picks)) as string[]).sort();
	const finding = (state: "open" | "accepted" | "resolved"): Pick => ({ type: "Finding", state });
	assert.deepEqual(await stately(finding("open")), ["leak"]);
	assert.deepEqual(await stately(finding("open"), finding("accepted")), ["dust", "leak"]);
	assert.deepEqual(await stately(finding("resolved"), { type: "Inventory" }), ["decoy", "fixed"]);
	assert.deepEqual(await stately(finding("open"), { type: "Finding" }), ["dust", "fixed", "leak"]);
	const types = await t.host.root(
		async (ctx) => {
			const knowledge = await ctx.get(Knowledge, { workspace: h.workspace, machine: machine as MachineId });
			return [await knowledge.types({ folder: project }, ctx), await knowledge.types({ folder: home }, ctx)];
		},
		context,
		{ principal: me },
	);
	assert.deepEqual(types, [["Finding", "Inventory", "Runbook"], []]);
});

it("tells how far to trust a page, as kb judges it", async () => {
	const page = (name: string, frontmatter: string) =>
		writeFileSync(join(project, `bundle/${name}.md`), `---\ntype: Finding\ntitle: ${name}\n${frontmatter}\n---\n\nx\n`);
	page("old", 'status: draft\nstale_after: "2020-01-01"\ngenerated: { by: "pi/x", at: "2019-05-04T10:00:00Z" }');
	page("checked", 'generated: { by: "pi/x", at: "2026-01-01" }\nverified: [{ by: "human:eda", at: "2026-01-02" }]');
	const me = await owner(t, context);
	const facts = (path: string) =>
		t.host.root(
			async (ctx) => {
				const knowledge = await ctx.get(Knowledge, { workspace: h.workspace, machine: machine as MachineId });
				return knowledge.facts({ folder: join(project, "bundle"), path }, ctx);
			},
			context,
			{ principal: me },
		);
	assert.deepEqual(await facts("old.md"), {
		type: "Finding", open: false, status: "draft", trust: "unverified", stale: true, changed: "2019-05-04T10:00:00Z", signer: userInfo().username, reviewers: [],
	});
	assert.deepEqual(await facts("checked.md"), {
		type: "Finding", open: false, status: "stable", trust: "human-reviewed", stale: false, changed: "2026-01-01", signer: userInfo().username, reviewers: ["eda"],
	});
	// Named: each person once, and only for the text as it is now.
	page("many", `generated: { by: "pi/x", at: "2026-01-02T00:00:00Z" }
verified:
  - { by: "human:early", at: "2026-01-01T00:00:00Z" }
  - { by: "human:eda", at: "2026-01-02" }
  - { by: "process:ci", at: "2026-01-03T00:00:00Z" }
  - { by: "human:bo", at: 2026-01-03T00:00:00Z }
  - { by: "human:eda", at: "2026-01-04T00:00:00Z" }`);
	assert.deepEqual(((await facts("many.md")) as { reviewers: string[] }).reviewers, ["eda", "bo"]);
	assert.equal(await facts("index.md"), null);
	assert.equal(await facts("../secret.md"), null);
});

it("signs a page off as the machine's user, and changes nothing else", async () => {
	const me = await owner(t, context);
	const as = <T>(who: PagePerson, call: (knowledge: any, ctx: any) => Promise<T>) =>
		t.host.root(
			async (ctx) => call(await ctx.get(Knowledge, { workspace: h.workspace, machine: machine as MachineId }), ctx),
			context,
			{ principal: who },
		);
	const folder = join(project, "bundle");
	const file = join(folder, "sign.md");
	const signOff = (text: string, path = "sign.md", who = me) =>
		as(who, (knowledge, ctx) => knowledge.signOff({ folder, path, text }, ctx));
	const entry = `{ by: "human:${userInfo().username}", at: "TIME" }`;
	const old = '{ by: "process:ci", at: "2020-01-01T00:00:00Z" }';
	const head = 'type: Finding # kept\ngenerated: { by: "pi/x", at: "2026-01-01T00:00:00Z" }\n';
	const forms: [string, string][] = [
		["", `verified:\n  - ${entry}\n`],
		["verified: []\ntitle: x\n", `verified: [${entry}]\ntitle: x\n`],
		["verified:\ntitle: x\n", `verified: [${entry}]\ntitle: x\n`],
		[`verified: [${old}]\n`, `verified: [${old}, ${entry}]\n`],
		[`verified: ${old}\n`, `verified: [${old}, ${entry}]\n`],
		[`verified:\n- ${old}\n\ntitle: x\n`, `verified:\n- ${old}\n- ${entry}\n\ntitle: x\n`],
		[
			"verified:\n  - by: process:ci\n    at: 2020-01-01\ntitle: x\n",
			`verified:\n  - by: process:ci\n    at: 2020-01-01\n  - ${entry}\ntitle: x\n`,
		],
		[
			"verified:\n  by: process:ci\n  at: 2020-01-01\ntitle: x\n",
			`verified:\n  - by: process:ci\n    at: 2020-01-01\n  - ${entry}\ntitle: x\n`,
		],
	];
	const body = "---\n\nverified: no\n\n---\nÄ end";
	for (const nl of ["\n", "\r\n"])
		for (const [before, after] of forms) {
			const text = `---\n${head}${before}${body}`.replaceAll("\n", nl);
			writeFileSync(file, text);
			assert.equal(await signOff(text), "signed", before);
			const now = readFileSync(file, "utf8").replace(/(human:[^"]+", at: ")[^"]+/, "$1TIME");
			assert.equal(now, `---\n${head}${after}${body}`.replaceAll("\n", nl));
			const facts = (await as(me, (knowledge, ctx) => knowledge.facts({ folder, path: "sign.md" }, ctx))) as {
				trust: string;
				reviewers: string[];
			};
			assert.equal(facts.trust, "human-reviewed");
			assert.deepEqual(facts.reviewers, [userInfo().username]);
		}
	// What isn't signed isn't touched.
	const refused = async (text: string, answer: string, read = text) => {
		writeFileSync(file, text);
		assert.equal(await signOff(read), answer);
		assert.equal(readFileSync(file, "utf8"), text);
	};
	await refused("---\ntype: Finding\n---\nnew\n", "changed", "---\ntype: Finding\n---\nold\n");
	await refused('---\ntype: Finding\ngenerated: { by: "pi/x", at: "2999-01-01T00:00:00Z" }\n---\n', "future");
	await refused("---\n{ type: Finding }\n---\n", "unsupported");
	await refused("---\ntitle: no concept\n---\n", "unsupported");
	await refused("# No frontmatter\n", "unsupported");
	const outside = "---\ntype: Finding\n---\n";
	writeFileSync(join(project, "outside.md"), outside);
	await assert.rejects(signOff(outside, "../outside.md"), /sysop: /);
	assert.equal(readFileSync(join(project, "outside.md"), "utf8"), outside);
	const guest = await person(t, { name: "Guest" }, context);
	await assert.rejects(signOff(outside, "sign.md", guest));
	rmSync(file);
});

it("says why a search failed", async () => {
	const me = await owner(t, context);
	writeFileSync(join(project, "bundle/broken.md"), "---\ntype: [\n---\nzram\n");
	assert.deepEqual(await search(me, "disk"), ["Swap isn't configured"], "a broken page hides no other");
	rmSync(join(project, "bundle/broken.md"));
	await assert.rejects(search(me, "zram", join(home, "gone")), /sysop: /);
});

/** What `who` does with root runs; `until` waits for a phase. */
const rooting = <T>(who: PagePerson, call: (root: any, until: (phase: Run["phase"], after?: number) => Promise<Run>, ctx: any) => Promise<T>) =>
	t.host.root(
		async (ctx) => {
			const root = await ctx.get(RootRun, { workspace: h.workspace, machine: machine as MachineId });
			const reach = async (phase: Run["phase"], after = -1) =>
				(await until(root.run, (run: Run | null) => run?.phase === phase && run.question > after, ctx)) as Run;
			return call(root, reach, ctx);
		},
		context,
		{ principal: who },
	);
const ran = (name: string) => (existsSync(join(home, `${name}.ran`)) ? readFileSync(join(home, `${name}.ran`), "utf8") : "");

it("runs a root script after a person's yes and password, and keeps the password nowhere", async () => {
	const me = await owner(t, context);
	const folder = join(rooted, "scripts");
	await rooting(me, async (root, reach, ctx) => {
		const run = await root.start({ folder, script: "fix-it" }, ctx);
		const asked = await reach("confirm");
		assert.match(asked.summary, /^Machine: .*\nAction: +apply\nScript: +fix-it\n[^]*SHA-256: +[a-f0-9]{64}\n/);
		assert.doesNotMatch(asked.summary, /y\/N|Enter d/);
		assert.equal(asked.project, rooted);
		// Started again meanwhile: the same run. An answer to another question, or to none asked, is refused.
		assert.equal(await root.start({ folder, script: "slow" }, ctx), run);
		await assert.rejects(root.confirm({ run, question: asked.question + 1, answer: "yes" }, ctx), /not asked any more/);
		await assert.rejects(root.password({ run, question: asked.question, password: "right" }, ctx), /not asked any more/);
		await root.confirm({ run, question: asked.question, answer: "show" }, ctx);
		const shown = await reach("confirm", asked.question);
		assert.match(shown.review!, /^== fix-it \(pinned\) ==\n#!\/bin\/bash\n# THE-SCRIPT/);
		assert.equal(shown.summary, asked.summary);
		assert.equal(ran("fix-it"), "");
		await root.confirm({ run, question: shown.question, answer: "yes" }, ctx);
		const first = await reach("password");
		assert.equal(first.text, "[sudo: authenticate] Password:");
		await assert.rejects(root.password({ run, question: first.question, password: "x\u0003" }, ctx));
		await root.password({ run, question: first.question, password: "wrong-secret" }, ctx);
		const second = await reach("password", first.question);
		assert.deepEqual([first.again, second.again], [false, true]);
		await root.password({ run, question: second.question, password: "right" }, ctx);
		const end = await reach("ended");
		assert.equal(end.status, 0);
		assert.match(end.text, /script exit status: 0/);
		assert.doesNotMatch(JSON.stringify(end), /wrong-secret|right/);
	});
	assert.equal(ran("fix-it"), "ran\n");
	await rooting(me, async (root, reach, ctx) => {
		const run = await root.start({ folder, script: null }, ctx);
		const asked = await reach("confirm");
		assert.match(asked.summary, /Action: +undo/);
		await root.confirm({ run, question: asked.question, answer: "yes" }, ctx);
		await root.password({ run, question: (await reach("password")).question, password: "right" }, ctx);
		assert.equal((await reach("ended")).status, 0);
	});
	assert.equal(ran("fix-it"), "ran\nundone\n");
});

it("runs nothing when it is given up, at either question", async () => {
	const me = await owner(t, context);
	await rooting(me, async (root, reach, ctx) => {
		for (const yes of [false, true]) {
			const run = await root.start({ folder: rooted, script: "slow" }, ctx);
			const asked = await reach("confirm");
			if (yes) {
				await root.confirm({ run, question: asked.question, answer: "yes" }, ctx);
				await reach("password");
			}
			await root.dismiss({ run }, ctx);
			const end = await reach("ended");
			assert.match(end.text, yes ? /before the script started; no run counted/ : /declined; nothing was run/);
		}
		// Neither left a lock or a half-recorded run behind.
		const run = await root.start({ folder: rooted, script: "slow" }, ctx);
		await reach("confirm");
		await root.dismiss({ run }, ctx);
		await reach("ended");
		await root.start({ folder: rooted, script: "gone" }, ctx);
		assert.match((await reach("ended")).text, /name a regular script/);
		await assert.rejects(root.start({ folder: home, script: "slow" }, ctx), /in no project/);
		await assert.rejects(root.start({ folder: rooted, script: "--list" }, ctx));
	});
	assert.equal(ran("slow"), "");
});

it("gives root runs to people with Use alone: no agent, no watcher, and none of another person's", async () => {
	const me = await owner(t, context);
	const editor = await person(t, { name: "Edo", in: [h.workspace], role: "editor" }, context);
	const watcher = await person(t, { name: "Vio", in: [h.workspace], role: "participant" }, context);
	await rooting(me, async (root, reach, ctx) => {
		const run = await root.start({ folder: rooted, script: "slow" }, ctx);
		const { question } = await reach("confirm");
		await rooting(editor, async (other, _reach, at) => {
			assert.equal(await until(other.run, () => true, at), null);
			await assert.rejects(other.confirm({ run, question, answer: "yes" }, at));
		});
		await root.dismiss({ run }, ctx);
		await reach("ended");
	});
	await assert.rejects(rooting(watcher, (root, _reach, ctx) => root.start({ folder: rooted, script: "slow" }, ctx)), /needs Use/);
	const agent = { kind: "agent", session: h.session } as never;
	await assert.rejects(rooting(agent, (root, _reach, ctx) => root.start({ folder: rooted, script: "slow" }, ctx)));
	assert.equal(ran("slow"), "");
});

it("leaves no question open and ends no script when Pi Roam stops", async () => {
	const connection = new Connection({ command: [piEnvDaemons().local!] });
	const at = { terminals: keptTerminals(connection), scope: "sysop-test" };
	const phase = (runs: RootRuns, key: string) => runs.of(key)?.shown.phase;
	const waitFor = (runs: RootRuns, key: string, is: Run["phase"]) => wait(() => phase(runs, key) === is, `${key} is ${is}`);
	try {
		// A Pi that ended without a word: the next one gives its question up, which would keep every other run out.
		const crashed = new RootRuns();
		await crashed.start("one", "slow", rooted, at, context);
		await waitFor(crashed, "one", "confirm");
		const next = new RootRuns();
		await next.start("two", "slow", rooted, at, context);
		await waitFor(next, "two", "confirm");
		await waitFor(crashed, "one", "ended");
		const { run, question } = next.of("two")!.shown;
		next.of("two")!.answer(run, question, "confirm", { kind: "yes" });
		await waitFor(next, "two", "password");
		next.of("two")!.answer(run, question + 1, "password", { kind: "password", password: "right" });
		await wait(() => readFileSync(join(home, "state/pending-run.json"), "utf8") !== "", "the run is recorded as started");
		await new Promise((resolve) => setTimeout(resolve, 500));
		next.stop();
		assert.equal(ran("slow"), "");
		await wait(() => ran("slow") === "ran\n", "the script runs to its end");
		await wait(() => !existsSync(join(home, "state/pending-run.json")), "its result is recorded");
		// A stop at a question gives it up.
		const last = new RootRuns();
		await last.start("three", "slow", rooted, at, context);
		await waitFor(last, "three", "confirm");
		last.stop();
		const after = new RootRuns();
		await after.start("four", "slow", rooted, at, context);
		await waitFor(after, "four", "confirm");
		after.stop();
		await wait(() => ran("slow") === "ran\n", "nothing else ran");
	} finally {
		connection.close();
	}
});
