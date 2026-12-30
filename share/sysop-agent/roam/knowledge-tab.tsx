// The Knowledge tab: a search box over the bundle of the machine and folder the conversation works in. The machine's
// `kb` searches; the tab lists the names of what it found, of the types picked, findings also by state (none: of any), and a name opens its page in the tab (`knowledge-page.tsx`).
// The page shown is the tab's piece of the address, so the browser's Back works, and other parts of the session open pages
// here (`open-pages.tsx`). The tab's own Back goes through the pages opened in it, then to the names.
import { Dropdown, Text } from "@earendil-works/elanor-react";
import { appendedPath, type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import {
	ActionRow,
	ErrorLine,
	NotAvailable,
	type PlainAccess,
	RowList,
	SearchField,
	useAction,
	useHeld,
	useMessages,
	usePopup,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useEffectEvent, useState } from "react";
import { type Found, isFinding, Knowledge, type Pick, QUERY_MAX, STATES } from "./knowledge.ts";
import type { PageSpot } from "./contract.web.ts";
import { KnowledgePage } from "./knowledge-page.tsx";
import { messages } from "./messages.ts";
import { type ProjectAt, useProject } from "./use-project.ts";

/** How long typing pauses before a search runs on the machine. */
const PAUSE_MS = 300;
const NO_MEMBERS = [] as const;
const TAB = { display: "flex", flexDirection: "column", height: "100%", boxSizing: "border-box", padding: 16, gap: 12 } as const;
const SCROLLED = { flex: 1, minHeight: 0, overflow: "auto" } as const;

export function KnowledgeTab({ session, conversation, route }: SidePartProps<PageSpot | undefined>) {
	const { t } = useMessages(messages);
	const where = useConversationLocation(session, conversation);
	switch (where.kind) {
		case "loading":
			return <Text>{t("loading")}</Text>;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={where.error} />;
		case "ready": {
			const at = where.chosen;
			if (at === null) return <Text>{t("nowhere")}</Text>;
			// Keyed by the place: no name found on one machine shows for another.
			return <Search at={at} key={`${session}\n${at.machine}\n${at.folder}`} route={route} session={session} />;
		}
	}
}

type Answer = { readonly asked: string } & (
	| { readonly kind: "answered"; readonly found: Found }
	| { readonly kind: "failed"; readonly error: string }
);

/** The pages opened in the tab before the one shown, for its Back; for that one (`at`) alone. */
type Trail = { readonly at: PageSpot; readonly before: readonly PageSpot[] };

function Search({
	session,
	at,
	route,
}: {
	readonly session: SessionId;
	readonly at: Location;
	readonly route: ViewRoute<PageSpot | undefined>;
}) {
	const { t } = useMessages(messages);
	const hold = useHeld(Knowledge, { workspace: session, machine: at.machine }, NO_MEMBERS);
	const knowledge = hold.kind === "ready" ? hold.held.plain : undefined;
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	const [typed, setTyped] = useState("");
	const query = typed.trim();
	const [picks, setPicks] = useState<readonly Pick[]>([]);
	// What is asked, as one value: an answer counts for it alone. Types alone list all their concepts.
	const asked = query === "" && picks.length === 0 ? undefined : JSON.stringify([query, picks]);
	const [answer, setAnswer] = useState<Answer>();
	const project = useProject(session, at);
	const page = route.value;
	const [trail, setTrail] = useState<Trail>();
	// Another page than the trail's came by the address (a chip, the browser's Back): nothing before it here.
	const before = page !== undefined && trail !== undefined && samePage(trail.at, page) ? trail.before : [];
	const show = (path: string) => {
		const next = { machine: page?.machine ?? at.machine, path };
		setTrail({ at: next, before: page === undefined ? [] : [...before, page] });
		route.go(next);
	};
	const back = () => {
		const last = before.at(-1);
		if (last !== undefined) setTrail({ at: last, before: before.slice(0, -1) });
		route.go(last);
	};
	const toNames = () => {
		if (page !== undefined) route.replace(undefined);
	};
	const search = useEffectEvent((signal: AbortSignal) =>
		action.overlap((ctx) =>
			knowledge!.search({ folder: at.folder, query, picks: [...picks] }, withAbortSignal(signal, ctx)),
		),
	);
	const ready = knowledge !== undefined;
	useEffect(() => {
		if (!ready || asked === undefined) return;
		const aborted = new AbortController();
		const timer = setTimeout(async () => {
			const result = await search(aborted.signal);
			// Something else was asked meanwhile: its own answer counts.
			if (aborted.signal.aborted) return;
			setAnswer(
				result.kind === "done"
					? { asked, kind: "answered", found: result.value }
					: { asked, kind: "failed", error: result.error },
			);
		}, PAUSE_MS);
		return () => {
			clearTimeout(timer);
			aborted.abort();
		};
	}, [ready, asked]);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "unavailable") return hold.why === undefined ? <NotAvailable /> : <Text>{hold.why}</Text>;
	const shown = answer?.asked === asked ? answer : undefined;
	return (
		<div data-sysop-knowledge="" style={TAB}>
			<SearchField
				data={{ "data-sysop-search": "" }}
				onChange={(text) => {
					setTyped(text.slice(0, QUERY_MAX));
					toNames();
				}}
				placeholder={t("search")}
				value={typed}
			/>
			{knowledge === undefined ? null : (
				<Types
					folder={at.folder}
					knowledge={knowledge}
					onPick={(picked) => {
						setPicks(picked);
						toNames();
					}}
					picked={picks}
				/>
			)}
			{page === undefined ? (
				<div style={SCROLLED}>
					{asked === undefined ? null : shown === undefined ? (
						<Text>{t("searching")}</Text>
					) : shown.kind === "failed" ? (
						<ErrorLine text={shown.error} />
					) : (
						<Results found={shown.found} onOpen={show} />
					)}
				</div>
			) : (
				<KnowledgePage
					// A new page starts at its top.
					key={`${page.machine}\n${page.path}`}
					onBack={back}
					onOpen={show}
					page={page}
					project={page.machine === at.machine ? project : NO_PROJECT}
					session={session}
				/>
			)}
		</div>
	);
}

/**
 * The bundle's types to pick from, and under findings their states; several at once, each adding to what is found; none
 * picked: all count. Nothing while the bundle has none.
 */
function Types({
	knowledge,
	folder,
	picked,
	onPick,
}: {
	readonly knowledge: PlainAccess<typeof Knowledge>;
	readonly folder: string;
	readonly picked: readonly Pick[];
	readonly onPick: (picks: readonly Pick[]) => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const action = useAction();
	const [types, setTypes] = useState<readonly string[]>([]);
	const load = useEffectEvent((signal: AbortSignal) =>
		action.overlap((ctx) => knowledge.types({ folder }, withAbortSignal(signal, ctx))),
	);
	useEffect(() => {
		const aborted = new AbortController();
		// A failure is the search's to say: it asks the same kb.
		void load(aborted.signal).then((result) => {
			if (!aborted.signal.aborted && result.kind === "done") setTypes(result.value);
		});
		return () => aborted.abort();
	}, []);
	if (types.length === 0) return null;
	const offered = types.flatMap((type): Pick[] => [
		{ type },
		...(isFinding(type) ? STATES.map((state) => ({ type, state })) : []),
	]);
	const words = (pick: Pick) => (pick.state === undefined ? pick.type : t("inState", pick.type, pick.state));
	return (
		<Dropdown.Root<string, true>
			multiple
			onOpenChange={popup.onOpenChange}
			onValueChange={(next) => onPick(offered.filter((pick) => next.includes(keyOf(pick))))}
			open={popup.open}
			value={picked.map(keyOf)}
		>
			<Dropdown.Control>
				<Dropdown.Trigger aria-label={t("types")} data-sysop-types="">
					<Dropdown.Value>
						{() => (picked.length === 0 ? t("allTypes") : picked.map(words).join(", "))}
					</Dropdown.Value>
					<Dropdown.Icon />
				</Dropdown.Trigger>
				<Dropdown.Clear aria-label={t("clearTypes")} />
			</Dropdown.Control>
			<Dropdown.Portal>
				<Dropdown.Positioner>
					<Dropdown.Popup>
						<Dropdown.List>
							{offered.map((pick) => (
								<Dropdown.Item data-sysop-type={keyOf(pick)} key={keyOf(pick)} value={keyOf(pick)}>
									<Dropdown.ItemText>{words(pick)}</Dropdown.ItemText>
									<Dropdown.ItemIndicator />
								</Dropdown.Item>
							))}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
}

/** A pick as the dropdown's value: a type has no line break. */
const keyOf = ({ type, state }: Pick) => (state === undefined ? type : `${type}\n${state}`);

const NO_PROJECT: ProjectAt = { kind: "none" };

const samePage = (a: PageSpot, b: PageSpot) => a.machine === b.machine && a.path === b.path;

function Results({ found, onOpen }: { readonly found: Found; readonly onOpen: (path: string) => void }) {
	const { t } = useMessages(messages);
	if (found.kind === "no-project") return <Text>{t("noProject")}</Text>;
	if (found.concepts.length === 0) return <Text>{t("nothing")}</Text>;
	return (
		<RowList>
			{found.concepts.map(({ path, title }) => (
				<ActionRow
					data={{ "data-sysop-concept": path }}
					key={path}
					label={title}
					onChoose={() => {
						const full = appendedPath(found.bundle, path);
						if (full !== undefined) onOpen(full);
					}}
					plain
				/>
			))}
		</RowList>
	);
}
