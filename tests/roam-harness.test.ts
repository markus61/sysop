// The Pi Roam plugin in a real session worker on Pi Roam's own test server, with the real sysop-results and a scripted
// model. Needs Pi Roam's packages; tests/roam.sh explains how to run it.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type FolderPath, until } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	builtInPlugin,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";

const PLUGIN = process.env.SYSOP_ROAM_PLUGIN!;
const home = mkdtempSync(join(tmpdir(), "sysop-roam-"));
const project = join(home, "project");
const outbox = join(home, ".sysop/outbox");
let t: TestServer;
let h: TestHarness;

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

before(async () => {
	process.env.HOME = home;
	mkdirSync(outbox, { recursive: true, mode: 0o700 });
	chmodSync(join(home, ".sysop"), 0o700);
	chmodSync(outbox, 0o700);
	mkdirSync(join(project, "bundle"), { recursive: true });
	mkdirSync(join(project, "scripts"));
	writeFileSync(join(project, "bundle/index.md"), "");
	writeFileSync(join(project, "bundle/localhost.md"), "");
	t = await testServer({ plugins: [PLUGIN, TEST_MODEL_PROVIDER] }, context);
	const machine = await t.host.root(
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
