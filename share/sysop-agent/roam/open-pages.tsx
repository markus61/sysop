// Opens the Markdown files of the session's sysop project in the Knowledge tab instead of Pi Roam's File pane, wherever
// they are pressed: a file's chip in the chat, a path in a tool's step, a row of the Files pane.
//
// All of these open a file by the one opener of the session's area (`useSessionSide().open`), and Pi Roam has no way to
// say which view opens a kind of file. So this puts itself before that opener while the session shows. Should Pi Roam
// change how files open, they show in its File pane again; tests/roam-page.test.ts notices.
import { pathBelow, type SessionId } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { FilePane } from "@earendil-works/pi-roam/v1/web/files";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { type SessionSide, type SideCommandsProps, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect } from "react";
import { KnowledgePane, type PageSpot } from "./contract.web.ts";
import { useProject } from "./use-project.ts";

/** Drawn, showing nothing, in every session with an area (the Knowledge tab's `commands`). */
export function OpenPages({ session, conversation }: SideCommandsProps<PageSpot | undefined>) {
	const where = useConversationLocation(session, conversation);
	const at = where.kind === "ready" ? where.chosen : null;
	return at === null ? null : <OpenPagesAt at={at} key={`${at.machine}\n${at.folder}`} session={session} />;
}

function OpenPagesAt({ session, at }: { readonly session: SessionId; readonly at: Location }) {
	const side = useSessionSide();
	const project = useProject(session, at);
	const root = project.kind === "found" ? project.root : undefined;
	const { machine } = at;
	useEffect(() => {
		if (side === undefined || root === undefined) return;
		return openBefore(side, (spot) => spot.machine === machine && isPage(root, spot.path));
	}, [side, root, machine]);
	return null;
}

/** Whether `path` is a Markdown file of the project in `root`. */
export function isPage(root: string, path: string): boolean {
	return /\.md$/i.test(path) && (pathBelow(root, path)?.length ?? 0) > 0;
}

/** Makes `side` open the files `ours` names in the Knowledge tab; answers how to undo it. */
export function openBefore(side: SessionSide, ours: (spot: PageSpot) => boolean): () => void {
	// Its two forms (a view and its value, a thing) as one: what isn't ours goes on as it came.
	const own = side.open as (this: SessionSide, ...args: unknown[]) => void;
	const open = (...args: unknown[]) => {
		const [target, value] = args;
		const spot = value as PageSpot | undefined;
		const file = typeof target === "object" && (target as { part?: unknown } | null)?.part === FilePane.part;
		if (file && typeof spot?.path === "string" && ours(spot)) {
			const { machine, path } = spot;
			return own.call(side, KnowledgePane, { machine, path });
		}
		return own.apply(side, args);
	};
	try {
		side.open = open as SessionSide["open"];
	} catch {
		return () => {}; // Not to be changed any more: files open where Pi Roam opens them.
	}
	return () => {
		if (side.open === open) side.open = own as SessionSide["open"];
	};
}
