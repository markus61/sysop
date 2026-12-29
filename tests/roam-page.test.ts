// The Knowledge tab in a real browser on Pi Roam's test server, with the real kb. tests/roam.sh runs it where there is
// a Chrome or Chromium. SYSOP_SCREENSHOT names a file for a picture of the result.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, sessionOf, type ThingId, until, uuidv7 } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { ROOT_CONVERSATION_ID } from "@earendil-works/pi-roam/v1/worker";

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
		writeFileSync(join(project, `bundle/c${i}.md`), `---\ntype: ${["Finding", "Resolution", "Inventory"][i]}\ntitle: ${title}\nstatus: draft\ngenerated: { by: "pi/x", at: "2026-12-19" }\n---\n\n# Overview\n\n${text}\n`);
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
		assert.equal(await browser.text("[data-sysop-facts]"), "Draft · Unverified · Changed 19 Dec 2026");
		if (process.env.SYSOP_SCREENSHOT) {
			const { data } = (await browser.call("Page.captureScreenshot")) as { data: string };
			writeFileSync(process.env.SYSOP_SCREENSHOT, Buffer.from(data, "base64"));
		}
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
		await browser.wait(`document.querySelector("[data-sysop-facts]").textContent.startsWith("Draft")`);
		await press(chip("scripts/README.md"));
		await browser.wait(`document.querySelector("[data-sysop-page='README.md']")?.textContent.includes("Scripts")`);
		assert.equal(await browser.evaluate(`document.querySelector("[data-sysop-facts]")`), null, "no page of the bundle");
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
