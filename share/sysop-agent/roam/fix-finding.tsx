// The Fix button of an open finding: makes a session beside this one, in the finding's project on its machine, sends it
// the configured prompt (`FixPromptKind`) as the person, and opens it. The button is there where the person may make a
// session and the prompt isn't disabled.
import { Button } from "@earendil-works/elanor-react";
import { idOf, mayMake, type SessionId, sessionOf, uuidv7, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ErrorLine,
	inEffectOf,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	useThing,
	useThings,
	useWatch,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { firstOffered, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useMainConversation, useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { FixPromptKind } from "./contract.ts";
import { fixPrompt } from "./fix-prompt.ts";
import { messages } from "./messages.ts";

const INFO = ["info"] as const;
const TEXT = ["text"] as const;
const NO_READ = [] as const;
const PROMPTS = { kind: FixPromptKind } as const;
/** The longest name of a session. */
const NAME_MAX = 200;

/** A finding: its project's folder and machine, its file below that folder, its title. */
export type Finding = { readonly project: Location; readonly file: string; readonly title: string };

export function FixFinding({ session, finding }: { readonly session: SessionId; readonly finding: Finding }) {
	const own = useWorkspace(session, INFO);
	const prompts = useThings(session, PROMPTS);
	const row = prompts.kind === "ready" ? inEffectOf(prompts.rows, FixPromptKind.name) : undefined;
	const parent = own.kind === "ready" ? own.held.data.info.parent : null;
	const prompt = useThing(FixPromptKind, session, row && idOf(FixPromptKind, row), TEXT);
	if (parent === null || prompt.kind !== "ready") return null;
	return <FixIn finding={finding} place={parent} prompt={prompt.held.data.text} />;
}

/** A session made for the finding, and the message for it: a press after a failed send sends the same one again. */
type Made = { readonly session: SessionId; readonly text: string; readonly requestId: string };

function FixIn({
	place,
	prompt,
	finding,
}: {
	readonly place: WorkspaceId;
	readonly prompt: string;
	readonly finding: Finding;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const held = useWorkspace(place, NO_READ);
	const makes = useWatch(held.kind === "ready" ? held.held.can.present?.makes : undefined);
	const make = held.kind === "ready" ? held.held.can.make : undefined;
	const action = useAction(held.kind === "ready" ? held.held : undefined);
	const nearest = useNearestDefaults(place);
	const models = useSessionModels(place, "new");
	const [made, setMade] = useState<Made>();
	const [sending, setSending] = useState(false);
	const [failed, setFailed] = useState<string>();
	if (make === undefined || makes === undefined || !mayMake(makes, SessionWorkspace)) return null;
	const known = nearest.kind === "ready" && models.kind === "ready";
	const start = async () => {
		setFailed(undefined);
		if (made !== undefined) return setSending(true);
		if (!known) return;
		// As Pi Roam's own start screen chooses them.
		const model = nearest.defaults?.model ?? firstOffered(models.rows);
		if (model === null) return setFailed(t("fixNoModel"));
		const result = await action.run((ctx) =>
			make.makeWorkspace(
				{
					kind: SessionWorkspace.name,
					name: t("fixSession", finding.title).slice(0, NAME_MAX),
					input: {
						model,
						location: { kind: "folder", location: finding.project },
						...(nearest.defaults?.shared === false ? { shared: false } : {}),
					},
				},
				ctx,
			),
		);
		if (result.kind !== "done") return;
		const text = fixPrompt(prompt, finding.file, finding.title);
		setMade({ session: sessionOf(result.value.workspace), text, requestId: uuidv7() });
		setSending(true);
	};
	const error =
		failed ??
		action.error ??
		(nearest.kind === "failed"
			? nearest.error
			: models.kind === "failed"
				? models.error
				: models.kind === "unavailable"
					? models.why
					: undefined);
	return (
		<>
			{error === undefined ? null : (
				<div style={{ flexBasis: "100%" }}>
					<ErrorLine text={error} />
				</div>
			)}
			<Button
				data-sysop-fix=""
				disabled={!known}
				hierarchy="secondary"
				iconStart={<span aria-hidden="true">🔧</span>}
				onClick={() => void start()}
				pending={action.pending || sending}
				style={{ borderRadius: 999 }}
			>
				{t("fix")}
			</Button>
			{made === undefined || !sending ? null : (
				<Send
					made={made}
					onDone={(why) => {
						setSending(false);
						if (why !== undefined) return setFailed(why);
						setMade(undefined);
						links.open({ kind: "workspace", workspace: made.session });
					}}
				/>
			)}
		</>
	);
}

/** Sends the message to its session once that takes it; tells `onDone` once, with why it was not sent. */
function Send({ made, onDone }: { readonly made: Made; readonly onDone: (failed: string | undefined) => void }) {
	const { t } = useMessages(messages);
	const { session, text, requestId } = made;
	const main = useMainConversation(session);
	const conversation = main.kind === "ready" ? main.main : undefined;
	const feed = useHeld(AgentConversation, conversation && { session, conversation }, NO_READ);
	const sender = feed.kind === "ready" ? feed.held.can.send : undefined;
	const action = useAction(feed.kind === "ready" ? feed.held : undefined);
	const refused =
		main.kind === "failed"
			? main.error
			: feed.kind === "failed"
				? feed.error
				: main.kind === "unavailable" || feed.kind === "unavailable" || (feed.kind === "ready" && sender === undefined)
					? t("fixNotSent")
					: undefined;
	const begun = useRef(false);
	const send = useEffectEvent(async () => {
		const result = await action.overlap((ctx) => sender!.submit({ parts: [text], whenBusy: "steer", requestId }, ctx));
		onDone(result.kind === "failed" ? result.error : undefined);
	});
	const refuse = useEffectEvent((why: string) => onDone(why));
	const ready = sender !== undefined;
	useEffect(() => {
		if (begun.current || (!ready && refused === undefined)) return;
		begun.current = true;
		if (refused !== undefined) refuse(refused);
		else void send();
	}, [ready, refused]);
	return null;
}
