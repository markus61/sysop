// A page of the bundle in the Knowledge tab, read through Pi Roam's own file access (`Files`), so by its rules on who
// reaches what. It may also be a Markdown file elsewhere in the project, such as scripts/README.md. Drawn by its Markdown, which shows raw HTML as text. Links to other pages of the bundle open in the tab.
import {
	Markdown,
	type MarkdownHeadingProps,
	type MarkdownLinkProps,
	markdownComponents,
} from "@earendil-works/elanor-markdown/react";
import { Button, Heading, Text } from "@earendil-works/elanor-react";
import { appendedPath, lastName, parentPath, pathBelow, type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { ArrowBackIcon, ErrorLine, NotAvailable, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { createContext, type ReactNode, use, useEffect, useEffectEvent, useMemo, useState } from "react";
import { type Facts, Knowledge } from "./knowledge.ts";
import type { PageSpot } from "./contract.web.ts";
import { messages } from "./messages.ts";
import { linkedPage, pageOf } from "./page.ts";
import type { ProjectAt } from "./use-project.ts";

const NO_MEMBERS = [] as const;
const PAGE = { display: "flex", flexDirection: "column", flex: 1, minHeight: 0, gap: 12 } as const;
const SCROLLED = { flex: 1, minHeight: 0, overflow: "auto", overflowWrap: "anywhere", userSelect: "text" } as const;
const LINK = {
	all: "unset",
	color: "var(--semantic-color-text-link)",
	cursor: "pointer",
	textDecoration: "underline",
} as const;

/** The page links are read from, and what opens one: a component of the Markdown takes no more props. */
const Links = createContext<{ readonly from: string; readonly open: (path: string) => void } | undefined>(undefined);
const COMPONENTS = { link: PageLink, heading: PageHeading };
/** The page's own headings, below its title: their levels and sizes by depth. */
const LEVEL = { 1: 3, 2: 4, 3: 5, 4: 6, 5: 6, 6: 6 } as const;
const SIZE = { 1: 5, 2: 6, 3: 6, 4: 6, 5: 6, 6: 6 } as const;

type Loaded =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "not-text" }
	| { readonly kind: "failed"; readonly error: string };

/**
 * Where a page's links are read from: the bundle it is in, else its own folder; and its path below that. `concepts`:
 * whether kb knows the pages there.
 */
type Place = { readonly base: string; readonly path: string; readonly concepts: boolean };

function placeOf(file: string, project: ProjectAt): Place {
	const bundle = project.kind === "found" ? appendedPath(project.root, "bundle") : undefined;
	const names = bundle === undefined ? undefined : pathBelow(bundle, file);
	if (bundle !== undefined && names !== undefined) return { base: bundle, path: names.join("/"), concepts: true };
	return { base: parentPath(file) ?? file, path: lastName(file), concepts: false };
}

export function KnowledgePage({
	session,
	page,
	project,
	onOpen,
	onBack,
}: {
	readonly session: SessionId;
	readonly page: PageSpot;
	readonly project: ProjectAt;
	/** Opens another file by its full path. */
	readonly onOpen: (path: string) => void;
	readonly onBack: () => void;
}) {
	const { t } = useMessages(messages);
	const { machine, path } = page;
	const hold = useHeld(Files, { workspace: session, machine }, NO_MEMBERS);
	const files = hold.kind === "ready" ? hold.held.plain : undefined;
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	const [loaded, setLoaded] = useState<Loaded>();
	const place = placeOf(path, project);
	const read = useEffectEvent((file: string, signal: AbortSignal) =>
		action.overlap((ctx) => files!.read({ path: file }, withAbortSignal(signal, ctx))),
	);
	const ready = files !== undefined;
	useEffect(() => {
		if (!ready) return;
		const aborted = new AbortController();
		void read(path, aborted.signal).then((result) => {
			if (aborted.signal.aborted) return;
			setLoaded(
				result.kind === "failed"
					? result
					: result.value.kind === "text"
						? { kind: "text", text: result.value.text }
						: { kind: "not-text" },
			);
		});
		return () => aborted.abort();
	}, [ready, path]);
	return (
		<div data-sysop-page={place.path} style={PAGE}>
			<div>
				<Button density="compact" hierarchy="tertiary" iconStart={<ArrowBackIcon />} onClick={onBack}>
					{t("back")}
				</Button>
			</div>
			<div style={SCROLLED}>
				{hold.kind === "failed" ? (
					<ErrorLine text={hold.error} />
				) : hold.kind === "unavailable" ? (
					hold.why === undefined ? <NotAvailable /> : <Text>{hold.why}</Text>
				) : loaded === undefined || project.kind === "loading" ? (
					<Text>{t("loading")}</Text>
				) : loaded.kind === "failed" ? (
					<ErrorLine text={loaded.error} />
				) : loaded.kind === "not-text" ? (
					<Text>{t("notText")}</Text>
				) : (
					<PageText
						facts={place.concepts ? <PageFacts machine={machine} place={place} session={session} /> : null}
						onOpen={(linked) => {
							const full = appendedPath(place.base, linked);
							if (full !== undefined) onOpen(full);
						}}
						path={place.path}
						text={loaded.text}
					/>
				)}
			</div>
		</div>
	);
}

function PageText({
	path,
	text,
	facts,
	onOpen,
}: {
	readonly facts: ReactNode;
	readonly path: string;
	readonly text: string;
	readonly onOpen: (path: string) => void;
}) {
	const { title, body } = useMemo(() => pageOf(text), [text]);
	const links = useMemo(() => ({ from: path, open: onOpen }), [path, onOpen]);
	return (
		<Links value={links}>
			<div style={{ marginBottom: 16 }}>
				{title === undefined ? null : (
					<Heading level={2} size={4}>
						{title}
					</Heading>
				)}
				{facts}
			</div>
			<Markdown components={COMPONENTS} text={body} />
		</Links>
	);
}

/**
 * How far to trust the page, in one line under its title: its status, who checked it, whether it is out of date, when it
 * changed. The machine's kb judges it, as for the agents. Nothing for a page that is no concept.
 */
function PageFacts({
	session,
	machine,
	place,
}: {
	readonly session: SessionId;
	readonly machine: PageSpot["machine"];
	readonly place: Place;
}) {
	const { t } = useMessages(messages);
	const hold = useHeld(Knowledge, { workspace: session, machine }, NO_MEMBERS);
	const knowledge = hold.kind === "ready" ? hold.held.plain : undefined;
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	const [answer, setAnswer] = useState<Facts | null | "failed">();
	const ask = useEffectEvent((signal: AbortSignal) =>
		action.overlap((ctx) =>
			knowledge!.facts({ folder: place.base, path: place.path }, withAbortSignal(signal, ctx)),
		),
	);
	const ready = knowledge !== undefined;
	useEffect(() => {
		if (!ready) return;
		const aborted = new AbortController();
		void ask(aborted.signal).then((result) => {
			if (!aborted.signal.aborted) setAnswer(result.kind === "done" ? result.value : "failed");
		});
		return () => aborted.abort();
	}, [ready]);
	if (answer === null) return null;
	const refused = hold.kind === "failed" || hold.kind === "unavailable";
	const words =
		answer === "failed" || refused ? [t("noFacts")] : answer === undefined ? [] : [
			answer.status in STATUS ? t(STATUS[answer.status as keyof typeof STATUS]) : answer.status,
			t(TRUST[answer.trust]),
			...(answer.stale ? [t("stale")] : []),
			...(answer.changed !== null && !Number.isNaN(Date.parse(answer.changed)) ? [t("changed", answer.changed)] : []),
		];
	// Its line is there from the start, so the text below doesn't move.
	return (
		<div data-sysop-facts="" style={FACTS}>
			{words.join(" · ")}
		</div>
	);
}

const FACTS = { color: "var(--semantic-color-text-secondary)", fontSize: "0.875em", minHeight: "1.5em", marginTop: 4 } as const;
const STATUS = { stable: "stable", draft: "draft", deprecated: "deprecated" } as const;
const TRUST = {
	"human-reviewed": "humanReviewed",
	"machine-confirmed": "machineConfirmed",
	unverified: "unverified",
} as const;

function PageHeading({ depth, children }: MarkdownHeadingProps) {
	return (
		<Heading level={LEVEL[depth]} size={SIZE[depth]}>
			{children}
		</Heading>
	);
}

const WebLink = markdownComponents.link;

/** A web or mail link as Pi Roam draws it; one to a page of the bundle opens it here; any other is its words. */
function PageLink(props: MarkdownLinkProps) {
	const links = use(Links);
	const { target, children } = props;
	if (target.kind === "web") return <WebLink {...props} />;
	const path = links && linkedPage(links.from, target.raw);
	if (links === undefined || path === undefined) return children;
	return (
		<button data-sysop-link={path} onClick={() => links.open(path)} style={LINK} type="button">
			{children}
		</button>
	);
}
