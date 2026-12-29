// The Knowledge tab: a search box over the bundle of the machine and folder the conversation works in. The machine's
// `kb` searches; the tab lists the names of what it found, and a name opens its page in the tab (`knowledge-page.tsx`).
// Back goes through the pages to the names; typing goes to the names at once.
import { Text } from "@earendil-works/elanor-react";
import { type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import {
	ActionRow,
	ErrorLine,
	NotAvailable,
	RowList,
	SearchField,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useEffectEvent, useState } from "react";
import { type Found, Knowledge, QUERY_MAX } from "./knowledge.ts";
import { KnowledgePage } from "./knowledge-page.tsx";
import { messages } from "./messages.ts";

/** How long typing pauses before a search runs on the machine. */
const PAUSE_MS = 300;
const NO_MEMBERS = [] as const;
const TAB = { display: "flex", flexDirection: "column", height: "100%", boxSizing: "border-box", padding: 16, gap: 12 } as const;
const SCROLLED = { flex: 1, minHeight: 0, overflow: "auto" } as const;

export function KnowledgeTab({ session, conversation }: SidePartProps<undefined>) {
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
			return <Search at={at} key={`${session}\n${at.machine}\n${at.folder}`} session={session} />;
		}
	}
}

type Answer = { readonly query: string } & (
	| { readonly kind: "answered"; readonly found: Found }
	| { readonly kind: "failed"; readonly error: string }
);

function Search({ session, at }: { readonly session: SessionId; readonly at: Location }) {
	const { t } = useMessages(messages);
	const hold = useHeld(Knowledge, { workspace: session, machine: at.machine }, NO_MEMBERS);
	const knowledge = hold.kind === "ready" ? hold.held.plain : undefined;
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	const [typed, setTyped] = useState("");
	const query = typed.trim();
	const [answer, setAnswer] = useState<Answer>();
	// The pages opened from the names, the one shown last.
	const [pages, setPages] = useState<readonly OpenedPage[]>([]);
	const search = useEffectEvent((text: string, signal: AbortSignal) =>
		action.overlap((ctx) => knowledge!.search({ folder: at.folder, query: text }, withAbortSignal(signal, ctx))),
	);
	const ready = knowledge !== undefined;
	useEffect(() => {
		if (!ready || query === "") return;
		const aborted = new AbortController();
		const timer = setTimeout(async () => {
			const result = await search(query, aborted.signal);
			// Another text was typed meanwhile: its own answer counts.
			if (aborted.signal.aborted) return;
			setAnswer(
				result.kind === "done"
					? { query, kind: "answered", found: result.value }
					: { query, kind: "failed", error: result.error },
			);
		}, PAUSE_MS);
		return () => {
			clearTimeout(timer);
			aborted.abort();
		};
	}, [ready, query]);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "unavailable") return hold.why === undefined ? <NotAvailable /> : <Text>{hold.why}</Text>;
	const shown = answer?.query === query ? answer : undefined;
	const page = pages.at(-1);
	return (
		<div data-sysop-knowledge="" style={TAB}>
			<SearchField
				data={{ "data-sysop-search": "" }}
				onChange={(text) => {
					setTyped(text.slice(0, QUERY_MAX));
					setPages([]);
				}}
				placeholder={t("search")}
				value={typed}
			/>
			{page === undefined ? (
				<div style={SCROLLED}>
					{query === "" ? null : shown === undefined ? (
						<Text>{t("searching")}</Text>
					) : shown.kind === "failed" ? (
						<ErrorLine text={shown.error} />
					) : (
						<Results found={shown.found} onOpen={(opened) => setPages([opened])} />
					)}
				</div>
			) : (
				<KnowledgePage
					// A new page starts at its top.
					key={`${pages.length}\n${page.path}`}
					machine={at.machine}
					onBack={() => setPages((before) => before.slice(0, -1))}
					onOpen={(path) => setPages((before) => [...before, { bundle: page.bundle, path }])}
					page={page}
					session={session}
				/>
			)}
		</div>
	);
}

/** A page opened: its bundle's folder, and its path below it. */
export type OpenedPage = { readonly bundle: string; readonly path: string };

function Results({ found, onOpen }: { readonly found: Found; readonly onOpen: (page: OpenedPage) => void }) {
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
					onChoose={() => onOpen({ bundle: found.bundle, path })}
					plain
				/>
			))}
		</RowList>
	);
}
