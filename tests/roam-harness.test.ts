// The Pi Roam plugin in a real session worker on Pi Roam's own test server, with the real sysop-results and a scripted
// model. Needs Pi Roam's packages; tests/roam.sh explains how to run it.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type FolderPath, type ThingId, until } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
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

import { Knowledge } from "./plugin/knowledge.ts";

const PLUGIN = process.env.SYSOP_ROAM_PLUGIN!;
const home = mkdtempSync(join(tmpdir(), "sysop-roam-"));
const project = join(home, "project");
const outbox = join(home, ".sysop/outbox");
let t: TestServer;
let h: TestHarness;
let machine: ThingId;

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
const search = (who: PagePerson, query: string, folder = join(project, "scripts"), types: string[] = []) =>
	t.host.root(
		async (ctx) => {
			const knowledge = await ctx.get(Knowledge, { workspace: h.workspace, machine: machine as MachineId });
			const found = await knowledge.search({ folder, query, types }, ctx);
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
	assert.ok(rules.includes(`sysop-sudo --sysop-path ${project} <script-name>`));
	assert.doesNotMatch(rules, /@[A-Z]+@/);
	const [bash, skill, terminal] = h.results();
	assert.match(bash!.text, new RegExp(`id=${h.session}`));
	assert.match(skill!.text, /\d{4}/);
	assert.match(terminal!.text, /agents don't use terminals in a sysop project/);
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
	const picky = async (types: string[], query = "picky") => (await search(me, query, project, types) as string[]).sort();
	assert.deepEqual(await picky([]), ["one", "three", "two"]);
	assert.deepEqual(await picky(["Runbook", "Inventory"]), ["one", "two"]);
	assert.deepEqual(await picky(["Runbook"], ""), ["one"], "types alone list all of theirs");
	assert.deepEqual(await picky(["Runbook"], "zram"), []);
	assert.deepEqual(await picky(["--json"]), []);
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
		status: "draft", trust: "unverified", stale: true, changed: "2019-05-04T10:00:00Z",
	});
	assert.deepEqual(await facts("checked.md"), {
		status: "stable", trust: "human-reviewed", stale: false, changed: "2026-01-01",
	});
	assert.equal(await facts("index.md"), null);
	assert.equal(await facts("../secret.md"), null);
});

it("says why a search failed", async () => {
	const me = await owner(t, context);
	writeFileSync(join(project, "bundle/broken.md"), "---\ntype: [\n---\nzram\n");
	assert.deepEqual(await search(me, "disk"), ["Swap isn't configured"], "a broken page hides no other");
	rmSync(join(project, "bundle/broken.md"));
	await assert.rejects(search(me, "zram", join(home, "gone")), /sysop: /);
});
