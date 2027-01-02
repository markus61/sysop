// The Knowledge tab in a real browser on Pi Roam's test server, with the real kb. tests/roam.sh runs it where there is
// a Chrome or Chromium. SYSOP_SCREENSHOT names a file for a picture of the result.
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, idOf, sessionOf, type ThingId, ThingsList, until, uuidv7, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { openPage, owner, TEST_MODEL_PROVIDER, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { ROOT_CONVERSATION_ID } from "@earendil-works/pi-roam/v1/worker";
import { FixPromptKind } from "./plugin/contract.ts";
import { rootProject } from "./roam-sudo.ts";

it("opens as a tab, searches what is typed, lists names and opens their pages", async () => {
	const project = mkdtempSync(join(tmpdir(), "sysop-roam-page-"));
	const elsewhere = mkdtempSync(join(tmpdir(), "sysop-roam-else-"));
	writeFileSync(join(elsewhere, "notes.md"), "# Notes from elsewhere\n");
	mkdirSync(join(project, "bundle"));
	mkdirSync(join(project, "scripts"));
	writeFileSync(join(project, "scripts/README.md"), "# Scripts\n\nSee [the other](other.md).\n");
	writeFileSync(join(project, "scripts/fix.sh"), "echo fix\n");
	for (const name of ["index", "localhost"]) writeFileSync(join(project, `bundle/${name}.md`), "");
	const titles = ["No swap or zram configured", "Configure zram swap", "OS network configuration"];
	const text = "Fixed by [the script](/c1.md), see [the web](https://example.org/x).[^log]\n\n<script>window.bad = 1</script>\n\n[^log]: The run's log.";
	titles.forEach((title, i) => {
		writeFileSync(join(project, `bundle/c${i}.md`), `---\ntype: ${["Finding", "Resolution", "Inventory"][i]}\ntitle: ${title}\ntags: [${i === 0 ? "resolved" : "x"}]\nstatus: draft\ngenerated: { by: "pi/x", at: "2026-12-19" }\n---\n\n# Overview\n\n${text}\n`);
	});
	const page = await openPage(
		{
			plugins: [process.env.SYSOP_ROAM_PLUGIN!],
			as: owner,
			viewport: { width: 1300, height: 800, phone: false },
			allowWarnings: "the session has no model",
		},
		context,
	);
	const { browser, server, as } = page;
	const names = () =>
		browser.evaluate<string[]>(`[...document.querySelectorAll("[data-sysop-concept]")].map((e) => e.textContent)`);
	let machine: ThingId | undefined;
	try {
		const session = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const workspace = await things.pi({}, ctx);
			machine = await until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, (id) => id !== "", ctx);
			const location = { kind: "folder", location: { machine, folder: join(project, "scripts") } };
			const made = await makeWorkspace(
				things,
				SessionWorkspace,
				{ workspace, name: "Test", input: { location } as never, by: { kind: "person", person: as.person } },
				ctx,
			);
			return made.workspace;
		}, context);
		await page.open(`/at/w/${session}?app=pi.coding.app`);
		// The "+" after the pane's tabs, then the tab's entry in its menu.
		const button = (test: string) => `[...document.querySelectorAll("button, [role=menuitem]")].find((e) => ${test})`;
		const press = async (find: string) => {
			await browser.wait(find);
			await browser.evaluate(`${find}.setAttribute("data-press", "")`);
			await browser.click("[data-press]");
			await browser.evaluate(`document.querySelector("[data-press]")?.removeAttribute("data-press")`);
		};
		await press(button(`/^(add|open).*(view|tab)/i.test(e.getAttribute("aria-label") ?? "")`));
		await press(button(`e.textContent.trim() === "Knowledge"`));
		await browser.wait(`document.querySelector("[data-sysop-knowledge] input")`);
		await browser.type("[data-sysop-knowledge] input", "ZRAM");
		await browser.wait(`document.querySelectorAll("[data-sysop-concept]").length === 2`);
		assert.deepEqual((await names()).sort(), ["Configure zram swap", "No swap or zram configured"]);
		await press(`document.querySelector("[data-sysop-concept='c0.md']")`);
		await browser.wait(`document.querySelector("[data-sysop-page='c0.md'] h2")`);
		const shown = await browser.text("[data-sysop-page]");
		assert.match(shown, /No swap or zram configured/);
		assert.match(shown, /<script>window\.bad = 1<\/script>/, "raw HTML is text");
		assert.doesNotMatch(shown, /type: Finding|\[\^log\]/);
		assert.equal(await browser.evaluate(`document.querySelector("[data-sysop-page] a")?.href`), "https://example.org/x");
		await browser.wait(`document.querySelector("[data-sysop-facts]").textContent !== ""`);
		assert.equal(await browser.text("[data-sysop-facts]"), "Finding · Draft · Unverified · Changed 19 Dec 2026");
		await browser.wait(`document.querySelector("[data-sysop-sign-off]")`);
		if (process.env.SYSOP_SCREENSHOT) {
			const { data } = (await browser.call("Page.captureScreenshot")) as { data: string };
			writeFileSync(process.env.SYSOP_SCREENSHOT, Buffer.from(data, "base64"));
		}
		// Sign-off: of the text on screen only, as the machine's user; then the button goes.
		const c0 = join(project, "bundle/c0.md");
		const signButton = `document.querySelector("[data-sysop-sign-off]")`;
		await browser.wait(signButton);
		assert.match(await browser.text("[data-sysop-sign-off]"), new RegExp(`Sign off as ${userInfo().username}$`));
		appendFileSync(c0, "\nAdded meanwhile.\n");
		await press(signButton);
		await browser.wait(`document.querySelector("[data-sysop-page]").textContent.includes("Added meanwhile.")`);
		assert.match(await browser.text("[data-sysop-foot]"), /This page has changed/);
		assert.doesNotMatch(readFileSync(c0, "utf8"), /human:/);
		await press(signButton);
		await browser.wait(`document.querySelector("[data-sysop-facts]").textContent.includes("Reviewed by ${userInfo().username}")`);
		assert.match(await browser.text("[data-sysop-foot]"), /Signed off/);
		assert.equal(await browser.evaluate(signButton), null);
		assert.match(readFileSync(c0, "utf8"), new RegExp(`by: "human:${userInfo().username}"`));
		// Back: through the pages to the names, the search as it was.
		const back = `[...document.querySelectorAll("[data-sysop-page] button")].find((e) => e.textContent === "Back")`;
		await press(`document.querySelector("[data-sysop-link='c1.md']")`);
		await browser.wait(`document.querySelector("[data-sysop-page='c1.md'] h2")?.textContent === "Configure zram swap"`);
		await press(back);
		await browser.wait(`document.querySelector("[data-sysop-page='c0.md']")`);
		await press(back);
		await browser.wait(`document.querySelectorAll("[data-sysop-concept]").length === 2`);
		// Types: several at once, the search kept to them; cleared, all count again.
		const wantNames = (count: number) =>
			browser.wait(`document.querySelectorAll("[data-sysop-concept]").length === ${count}`);
		await browser.click("[data-sysop-types]");
		await press(`document.querySelector("[data-sysop-type='Resolution']")`);
		await wantNames(1);
		assert.deepEqual(await names(), ["Configure zram swap"]);
		await press(`document.querySelector("[data-sysop-type='Finding']")`);
		await wantNames(2);
		if (process.env.SYSOP_SCREENSHOT) {
			const { data } = (await browser.call("Page.captureScreenshot")) as { data: string };
			writeFileSync(`${process.env.SYSOP_SCREENSHOT}.types.png`, Buffer.from(data, "base64"));
		}
		// Findings by state, in the same menu.
		const row = (key: string) => `[...document.querySelectorAll("[data-sysop-type]")].find((e) => e.dataset.sysopType === ${JSON.stringify(key)})`;
		await press(row("Resolution"));
		await press(row("Finding"));
		await press(row("Finding\nopen"));
		await browser.wait(`document.querySelector("[data-sysop-knowledge]").textContent.includes("Nothing found.")`);
		await press(row("Finding\nresolved"));
		await wantNames(1);
		assert.deepEqual(await names(), ["No swap or zram configured"]);
		assert.equal(await browser.text("[data-sysop-types]"), "Finding · open, Finding · resolved");
		if (process.env.SYSOP_SCREENSHOT) {
			const { data } = (await browser.call("Page.captureScreenshot")) as { data: string };
			writeFileSync(`${process.env.SYSOP_SCREENSHOT}.types.png`, Buffer.from(data, "base64"));
		}
		for (const key of ["Finding\nopen", "Finding\nresolved", "Finding", "Resolution"]) await press(row(key));
		await browser.escape();
		assert.equal(await browser.text("[data-sysop-types]"), "Finding, Resolution");
		await press(`document.querySelector("[aria-label='All types again']")`);
		await browser.wait(`document.querySelector("[data-sysop-types]").textContent === "All types"`);

		// Files in the chat: the project's Markdown opens here, everything else in Pi Roam's File pane.
		const file = (path: string, label: string) =>
			({ kind: "mention", type: "pi.files.file", subject: { machine, path }, label }) as const;
		const chips = [
			file(join(project, "bundle/c2.md"), "bundle/c2.md"),
			file(join(project, "scripts/README.md"), "scripts/README.md"),
			file(join(project, "scripts/fix.sh"), "scripts/fix.sh"),
			file(join(elsewhere, "notes.md"), "notes.md"),
		];
		await server.host.root(
			async (ctx) => {
				const conversation = conversationKey(ROOT_CONVERSATION_ID);
				const feed = await ctx.get(AgentConversation, { session: sessionOf(session), conversation });
				const parts = chips.flatMap((chip) => [chip, " "]);
				await feed.submit!({ parts: parts as never, whenBusy: "steer", to: "people", requestId: uuidv7() }, ctx);
			},
			context,
			{ principal: as },
		);
		const chip = (label: string) =>
			`[...document.querySelectorAll("[data-chip-kind=mention]")].find((e) => e.textContent.startsWith(${JSON.stringify(label)}))`;
		const inFilePane = `document.querySelector("[data-files-pane-file]")`;
		await press(chip("bundle/c2.md"));
		await browser.wait(`document.querySelector("[data-sysop-page='c2.md'] h2")?.textContent === "OS network configuration"`);
		await browser.wait(`document.querySelector("[data-sysop-facts]").textContent.startsWith("Inventory · Draft")`);
		await press(chip("scripts/README.md"));
		await browser.wait(`document.querySelector("[data-sysop-page='README.md']")?.textContent.includes("Scripts")`);
		assert.equal(await browser.evaluate(`document.querySelector("[data-sysop-facts]")`), null, "no page of the bundle");
		assert.equal(await browser.evaluate(signButton), null);
		assert.equal(await browser.evaluate(inFilePane), null);
		await browser.back();
		await browser.wait(`document.querySelector("[data-sysop-page='c2.md']")`);
		await press(chip("scripts/fix.sh"));
		await browser.wait(`${inFilePane}?.dataset.filesPaneFile.endsWith("fix.sh")`);
		await press(chip("notes.md"));
		await browser.wait(`${inFilePane}?.dataset.filesPaneFile.endsWith("notes.md")`);
	} catch (error) {
		console.error(
			await browser.evaluate(
				`location.href + "\\n" + [...document.querySelectorAll("button, [role=menuitem]")].map((e) => e.getAttribute("aria-label") || e.textContent).join(" ; ") + "\\n" + document.body.innerText.slice(0, 1500)`,
			),
			browser.errors,
		);
		throw error;
	} finally {
		await page.close(context);
		rmSync(project, { recursive: true, force: true });
		rmSync(elsewhere, { recursive: true, force: true });
	}
});

it("starts a session that fixes an open finding, with the prompt as configured", async () => {
	const project = mkdtempSync(join(tmpdir(), "sysop-roam-fix-"));
	mkdirSync(join(project, "bundle/findings"), { recursive: true });
	mkdirSync(join(project, "scripts"));
	for (const name of ["index", "localhost"]) writeFileSync(join(project, `bundle/${name}.md`), "");
	const page = (path: string, type: string, tags: string) =>
		writeFileSync(join(project, "bundle", path), `---\ntype: ${type}\ntitle: Title of ${path}\ntags: ${tags}\n---\n\nfixable\n`);
	page("findings/swap.md", "Finding", "[finding, open, low]");
	page("findings/done.md", "Finding", "[finding, resolved, low]");
	page("other.md", "Inventory", "[open]");
	const opened = await openPage(
		{
			plugins: [process.env.SYSOP_ROAM_PLUGIN!, TEST_MODEL_PROVIDER],
			as: owner,
			viewport: { width: 1300, height: 800, phone: false },
			allowWarnings: "sessions without a model of their own",
		},
		context,
	);
	const { browser, server, as } = opened;
	const wait = async (expression: string) => {
		try {
			await browser.wait(expression);
		} catch (error) {
			console.error(await browser.evaluate(`location.href + "\\n" + document.body.innerText.slice(0, 2000)`), browser.errors);
			throw error;
		}
	};
	const press = async (find: string) => {
		await wait(find);
		await browser.evaluate(`${find}.setAttribute("data-press", "")`);
		await browser.click("[data-press]");
		await browser.evaluate(`document.querySelector("[data-press]")?.removeAttribute("data-press")`);
	};
	const button = (test: string) => `[...document.querySelectorAll("button, [role=menuitem]")].find((e) => ${test})`;
	const picture = async (name: string) => {
		if (!process.env.SYSOP_SCREENSHOT) return;
		const { data } = (await browser.call("Page.captureScreenshot")) as { data: string };
		writeFileSync(`${process.env.SYSOP_SCREENSHOT}.${name}.png`, Buffer.from(data, "base64"));
	};
	try {
		const { pi, session } = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const machine = await until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, (id) => id !== "", ctx);
			const input = { location: { kind: "folder", location: { machine, folder: join(project, "scripts") } } };
			const by = { kind: "person", person: as.person } as const;
			const made = await makeWorkspace(things, SessionWorkspace, { workspace: pi, name: "Look", input: input as never, by }, ctx);
			return { pi, session: made.workspace };
		}, context);
		await testModelProvider(server, { workspace: pi, by: as, script: ["On it."] }, context);
		let shownBefore = false;
		const show = async (path: string) => {
			await opened.open(`/at/w/${session}?app=pi.coding.app`);
			const tab = `document.querySelector("[data-sysop-knowledge] input")`;
			// Once opened, Pi Roam shows it again by itself.
			if (!shownBefore) {
				await press(button(`/^(add|open).*(view|tab)/i.test(e.getAttribute("aria-label") ?? "")`));
				await press(button(`e.textContent.trim() === "Knowledge"`));
				shownBefore = true;
			}
			await wait(tab);
			await browser.type("[data-sysop-knowledge] input", "fixable");
			await press(`document.querySelector("[data-sysop-concept='${path}']")`);
			await wait(`document.querySelector("[data-sysop-sign-off]")`);
		};
		const fix = `document.querySelector("[data-sysop-fix]")`;
		const sessions = () =>
			server.host.root(
				async (ctx) => {
					const place = await ctx.get(Workspace, { workspace: pi });
					const rows = await until(withTicks(place, "present")!.children, () => true, ctx);
					return (rows as unknown as { rows: { workspace: string; name: string }[] }).rows;
				},
				context,
				{ principal: as },
			);
		const inPrompt = <T>(workspace: typeof pi, call: (prompt: any, ctx: any, thing: any) => Promise<T>) =>
			server.host.root(
				async (ctx) => {
					const list = await ctx.get(ThingsList, { workspace, kind: FixPromptKind.name, from: "" });
					const [row] = (await until(list.list, ({ rows }) => rows.length > 0, ctx)).rows;
					const thing = idOf(FixPromptKind, row!)!;
					return call(await ctx.get(FixPromptKind.contract, { workspace, thing }), ctx, thing);
				},
				context,
				{ principal: as },
			);
		await show("findings/done.md");
		assert.equal(await browser.evaluate(fix), null, "a resolved finding");
		await show("other.md");
		assert.equal(await browser.evaluate(fix), null, "no finding");

		await show("findings/swap.md");
		await wait(`${fix} && !${fix}.disabled`);
		const left = (find: string) => `${find}.getBoundingClientRect().left`;
		assert.ok(await browser.evaluate(`${left(fix)} < ${left(`document.querySelector("[data-sysop-sign-off]")`)}`));
		await picture("fix");
		await press(fix);
		await wait(`!location.href.includes("${session}") && document.body.innerText.includes("Please sysop fix finding bundle/findings/swap.md")`);
		await wait(`document.body.innerText.includes("On it.")`);
		await picture("fixing");
		assert.deepEqual((await sessions()).map(({ name }) => name).sort(), ["Fix: Title of findings/swap.md", "Look"]);

		// Configured: the next session gets the new text; blank, the built-in one is back.
		const text = (prompt: any) => prompt.text.value as string;
		await inPrompt(pi, (prompt, ctx) => withTicks(prompt, "edit")!.set({ text: "Repair {title} ({finding}), {x}" } as never, ctx));
		await show("findings/swap.md");
		await press(fix);
		await wait(`document.body.innerText.includes("Repair Title of findings/swap.md (bundle/findings/swap.md), {x}")`);
		assert.equal((await sessions()).length, 3);
		await inPrompt(pi, (prompt, ctx) => withTicks(prompt, "edit")!.set({ text: " " } as never, ctx));
		assert.equal(await inPrompt(pi, async (prompt) => text(prompt)), "Please sysop fix finding {finding}");

		// In Settings: typed and saved.
		await opened.open(`/at/w/${pi}/-/~settings?app=pi.coding.app`);
		await press(`[...document.querySelectorAll("a, button")].find((e) => e.textContent.trim().startsWith("Fix prompt"))`);
		await wait(`document.querySelector("textarea[data-sysop-fix-prompt]")?.value === "Please sysop fix finding {finding}"`);
		await browser.type("textarea[data-sysop-fix-prompt]", " now");
		await picture("settings");
		const save = `document.querySelector("[data-sysop-fix-prompt-save]")`;
		await press(save);
		await wait(`${save}.disabled`);
		assert.match(await inPrompt(pi, async (prompt) => text(prompt)), / now$/);

		// Disabled at a place: no button there.
		await inPrompt(session, async (_prompt, ctx, thing) => {
			const place = await ctx.get(Workspace, { workspace: session });
			await (withTicks(place, "hide") as any).hideThing({ thing, shown: false }, ctx);
		});
		await show("findings/swap.md");
		await new Promise((resolve) => setTimeout(resolve, 1000));
		assert.equal(await browser.evaluate(fix), null, "disabled here");
	} finally {
		await opened.close(context);
		rmSync(project, { recursive: true, force: true });
	}
});

it("runs a handed-over script as root from a dialog, in the right project only", async () => {
	const base = mkdtempSync(join(tmpdir(), "sysop-roam-root-"));
	const project = rootProject(base, process.env.SYSOP_ROOT!);
	const opened = await openPage(
		{
			plugins: [process.env.SYSOP_ROAM_PLUGIN!, TEST_MODEL_PROVIDER],
			as: owner,
			viewport: { width: 1300, height: 800, phone: false },
			allowWarnings: "sessions without a model of their own",
		},
		context,
	);
	const { browser, server, as } = opened;
	const wait = async (expression: string) => {
		try {
			await browser.wait(expression);
		} catch (error) {
			console.error(expression, await browser.evaluate(`location.href + "\\n" + document.body.innerText.slice(0, 2500)`), browser.errors);
			throw error;
		}
	};
	const one = (name: string) => `document.querySelector("[data-sysop-root${name}]")`;
	const press = async (find: string) => {
		await wait(find);
		await browser.evaluate(`${find}.setAttribute("data-press", "")`);
		await browser.click("[data-press]");
		await browser.evaluate(`document.querySelector("[data-press]")?.removeAttribute("data-press")`);
	};
	const picture = async (name: string) => {
		if (!process.env.SYSOP_SCREENSHOT) return;
		const { data } = (await browser.call("Page.captureScreenshot")) as { data: string };
		writeFileSync(`${process.env.SYSOP_SCREENSHOT}.${name}.png`, Buffer.from(data, "base64"));
	};
	const ran = () => (existsSync(join(base, "fix-it.ran")) ? readFileSync(join(base, "fix-it.ran"), "utf8") : "");
	try {
		const { pi, machine } = await server.host.root(async (ctx) => {
			const pi = await (await ctx.get(Things, {})).pi({}, ctx);
			const machine = await until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, (id) => id !== "", ctx);
			return { pi, machine };
		}, context);
		const provider = await testModelProvider(
			server,
			{
				workspace: pi,
				by: as,
				script: ["Elsewhere.\n\nNeeds root: ssh -t web1 sysop-sudo fix-it", "Low risk.\n\nNeeds root: sysop-sudo fix-it"],
			},
			context,
		);
		const workspace = await server.host.root(async (ctx) => {
			const location = { kind: "folder", location: { machine, folder: join(project, "scripts") } };
			const input = { location, model: { provider, model: "faux-1", thinking: "off" } };
			const by = { kind: "person", person: as.person } as const;
			const things = await ctx.get(Things, {});
			return (await makeWorkspace(things, SessionWorkspace, { workspace: pi, name: "Root", input: input as never, by }, ctx)).workspace;
		}, context);
		await opened.open(`/at/w/${workspace}?app=pi.coding.app`);
		const say = (text: string) =>
			server.host.root(
				async (ctx) => {
					const conversation = conversationKey(ROOT_CONVERSATION_ID);
					const feed = await ctx.get(AgentConversation, { session: sessionOf(workspace), conversation });
					await feed.submit!({ parts: [text] as never, whenBusy: "steer", requestId: uuidv7() }, ctx);
				},
				context,
				{ principal: as },
			);
		await say("First.");
		await wait(`document.body.innerText.includes("ssh -t web1")`);
		await say("Second.");
		await wait(one(""));
		assert.equal(await browser.evaluate(`document.querySelectorAll("[data-sysop-root]").length`), 1, "no button for another machine");
		await picture("root-button");

		// Cancelled: nothing runs, and the next press asks anew.
		await press(one(""));
		await wait(one("-summary"));
		assert.match(await browser.text("[data-sysop-root-summary]"), new RegExp(`Script: +fix-it[^]*Project: ${project}`));
		await press(one("-cancel"));
		await wait(`!${one("-run")}`);
		await press(one(""));
		await press(one("-show"));
		await wait(`${one("-review")}?.textContent.includes("# THE-SCRIPT")`);
		await picture("root-confirm");
		await press(one("-yes"));
		await wait(`document.activeElement?.type === "password"`);
		await picture("root-password");
		await browser.type("[data-sysop-root-password] input, input[data-sysop-root-password]", "right");
		assert.equal(ran(), "");
		await press(one("-send"));
		await wait(`${one("-said")}?.textContent.includes("script exit status: 0")`);
		await picture("root-done");
		assert.equal(ran(), "ran\n");
		await press(one("-close"));
		await wait(`!${one("-run")}`);
	} finally {
		await opened.close(context);
		rmSync(base, { recursive: true, force: true });
	}
});
