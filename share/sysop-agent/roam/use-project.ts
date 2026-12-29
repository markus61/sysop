// The sysop project a conversation works in, on the page: asked of the machine once per place.
import { type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import { Knowledge } from "./knowledge.ts";

const NO_MEMBERS = [] as const;

export type ProjectAt =
	| { readonly kind: "loading" }
	/** In no project, or not to be known: no access, the machine away. */
	| { readonly kind: "none" }
	| { readonly kind: "found"; readonly root: string };

const LOADING: ProjectAt = { kind: "loading" };
const NONE: ProjectAt = { kind: "none" };

export function useProject(session: SessionId, at: Location): ProjectAt {
	const hold = useHeld(Knowledge, { workspace: session, machine: at.machine }, NO_MEMBERS);
	const knowledge = hold.kind === "ready" ? hold.held.plain : undefined;
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	const [project, setProject] = useState(LOADING);
	const ask = useEffectEvent((signal: AbortSignal) =>
		action.overlap((ctx) => knowledge!.project({ folder: at.folder }, withAbortSignal(signal, ctx))),
	);
	const ready = knowledge !== undefined;
	useEffect(() => {
		if (!ready) return;
		const aborted = new AbortController();
		void ask(aborted.signal).then((result) => {
			if (aborted.signal.aborted) return;
			setProject(result.kind === "done" && result.value !== null ? { kind: "found", root: result.value } : NONE);
		});
		return () => aborted.abort();
	}, [ready]);
	return hold.kind === "failed" || hold.kind === "unavailable" ? NONE : project;
}
