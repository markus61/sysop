// "Run as root…" under an answer that ends with a hand-over line, and its dialog: sysop-sudo's summary and question, then
// sudo's password. The button is there only where the line is for the project and machine the conversation works on.
import { Button, Field, Input, Text } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ConversationKey, Location } from "@earendil-works/pi-roam/v1/harness";
import {
	ErrorLine,
	SheetFrame,
	useAction,
	useHeld,
	useMessages,
	useSheet,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { type AnswerFootProps, type SideCommandsProps, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { type FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { PageSpot } from "./contract.web.ts";
import { type Handover, handoverOf, isFor } from "./handover.ts";
import { messages } from "./messages.ts";
import { OpenPages } from "./open-pages.tsx";
import { RootRun, type Run } from "./root-run.ts";
import { useProject } from "./use-project.ts";

const RUN = ["run"] as const;
const THIS_DEVICE = { kind: ThisDevice } as const;
const SHEET = "root-run";

/** An answer's foot isn't told its session, so each session's area says here which one it shows. */
type Shown = { readonly session: SessionId; readonly conversation: ConversationKey };
const areas = new Map<string, Shown>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => void listeners.delete(listener);
};
const changed = () => {
	for (const listener of listeners) listener();
};

/** Drawn, showing nothing, in every session with an area (the Knowledge tab's `commands`). */
export function SideCommands(props: SideCommandsProps<PageSpot | undefined>) {
	const { session, conversation } = props;
	const area = useSessionSide()?.area;
	useEffect(() => {
		if (area === undefined) return;
		const shown = { session, conversation };
		areas.set(area, shown);
		changed();
		return () => {
			if (areas.get(area) === shown) areas.delete(area);
			changed();
		};
	}, [area, session, conversation]);
	return <OpenPages {...props} />;
}

export function RootFoot(props: AnswerFootProps) {
	const { BuiltIn } = props;
	const handover = useMemo(() => handoverOf(props.answer.markdown), [props.answer.markdown]);
	return (
		<>
			{handover === undefined ? null : <Offer handover={handover} />}
			<BuiltIn {...props} />
		</>
	);
}

function Offer({ handover }: { readonly handover: Handover }) {
	const area = useSessionSide()?.area;
	const shown = useSyncExternalStore(subscribe, () => (area === undefined ? undefined : areas.get(area)));
	return shown === undefined ? null : <OfferIn handover={handover} {...shown} />;
}

function OfferIn({ session, conversation, handover }: Shown & { readonly handover: Handover }) {
	const where = useConversationLocation(session, conversation);
	const at = where.kind === "ready" ? where.chosen : null;
	return at === null ? null : (
		<OfferAt at={at} handover={handover} key={`${at.machine}\n${at.folder}`} session={session} />
	);
}

type At = { readonly session: SessionId; readonly at: Location; readonly handover: Handover };

function OfferAt(props: At) {
	const { session, at, handover } = props;
	const project = useProject(session, at);
	const machines = useMachines(session);
	const own = useThings(session, THIS_DEVICE);
	const row = machines.kind === "ready" ? machines.rows.find(({ machine }) => machine === at.machine) : undefined;
	if (project.kind !== "found" || row === undefined || own.kind !== "ready") return null;
	const thisDevice = own.rows.some(({ thing }) => (thing as string) === at.machine);
	return isFor(handover, project.root, row.name, thisDevice) ? <RunAsRoot {...props} /> : null;
}

function RunAsRoot({ session, at, handover }: At) {
	const { t } = useMessages(messages);
	const hold = useHeld(RootRun, { workspace: session, machine: at.machine }, RUN);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const calls = held?.plain;
	const starting = useAction(held);
	const closing = useAction(held);
	const sheet = useSheet();
	const [mine, setMine] = useState<string>();
	if (held === undefined || calls === undefined) return null;
	const now = held.data.run;
	const run = now !== null && now.run === mine ? now : undefined;
	const start = async () => {
		setMine(undefined);
		let started: string | undefined;
		let closed = false;
		// Closed in any way, also by Back, and maybe before sysop-sudo is there.
		const giveUp = () => {
			if (started !== undefined) void closing.overlap((ctx) => calls.dismiss({ run: started! }, ctx));
		};
		sheet.open(SHEET, {
			ended: () => {
				closed = true;
				giveUp();
			},
		});
		const result = await starting.overlap((ctx) => calls.start({ folder: at.folder, script: handover.script }, ctx));
		if (result.kind !== "done") return;
		started = result.value;
		if (closed) giveUp();
		else setMine(started);
	};
	return (
		<div style={{ marginTop: 12 }}>
			<Button data-sysop-root="" hierarchy="secondary" onClick={() => void start()}>
				{t("runAsRoot")}
			</Button>
			{!sheet.isOpen(SHEET) ? null : (
				<SheetFrame onClose={sheet.close} title={t("rootTitle", run === undefined ? handover.script : run.script)}>
					<div data-sysop-root-run={run?.phase ?? "starting"} style={SHEET_BODY}>
						{starting.error !== undefined ? (
							<ErrorLine text={starting.error} />
						) : run === undefined ? (
							<Text>{t("rootStarting")}</Text>
						) : (
							<Steps held={held} onClose={sheet.close} run={run} />
						)}
					</div>
				</SheetFrame>
			)}
		</div>
	);
}

const SHEET_BODY = { display: "flex", flexDirection: "column", gap: 12 } as const;
const ROW = { display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 8 } as const;
const PRINTED = {
	margin: 0,
	maxHeight: "28vh",
	overflow: "auto",
	overflowWrap: "anywhere",
	whiteSpace: "pre-wrap",
	userSelect: "text",
	fontFamily: "monospace",
	fontSize: "0.8125rem",
} as const;

/** What `RunAsRoot` holds. */
type HeldRun = Extract<ReturnType<typeof useRootRun>, { kind: "ready" }>["held"];
const useRootRun = (session: SessionId, at: Location) => useHeld(RootRun, { workspace: session, machine: at.machine }, RUN);

function Steps({ run, held, onClose }: { readonly run: Run; readonly held: HeldRun; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { question } = run;
	const answer = (answer: "yes" | "show") =>
		void action.run((ctx) => held.plain.confirm({ run: run.run, question, answer }, ctx));
	const error = action.error === undefined ? null : <ErrorLine text={action.error} />;
	switch (run.phase) {
		case "working":
			return <Text aria-live="polite">{t(run.confirmed ? "rootWorking" : "rootStarting")}</Text>;
		case "confirm":
			return (
				<>
					<pre data-sysop-root-summary="" style={PRINTED}>{`${run.summary}\n${t("rootProject", run.project)}`}</pre>
					{run.review === null ? null : (
						<pre data-sysop-root-review="" style={PRINTED}>
							{run.review}
						</pre>
					)}
					{run.cut ? <ErrorLine text={t("rootCut")} /> : null}
					{error}
					<div style={ROW}>
						{run.review !== null ? null : (
							<Button data-sysop-root-show="" disabled={action.pending} hierarchy="tertiary" onClick={() => answer("show")}>
								{t("rootShow")}
							</Button>
						)}
						<Button data-sysop-root-cancel="" hierarchy="secondary" onClick={onClose}>
							{t("rootCancel")}
						</Button>
						<Button data-sysop-root-yes="" onClick={() => answer("yes")} pending={action.pending} semantic="negative">
							{t("rootExecute", run.script)}
						</Button>
					</div>
				</>
			);
		case "password":
			// Keyed by the question: another one starts with an empty field.
			return <Password held={held} key={question} onClose={onClose} run={run} />;
		case "lost":
			return <Ended onClose={onClose} text="" title={t("rootLost")} />;
		case "ended":
			return (
				<Ended
					onClose={onClose}
					text={run.text}
					title={run.status === 0 ? t("rootDone") : run.confirmed ? t("rootFailed", run.status) : t("rootFailed", null)}
				/>
			);
	}
}

function Password({ run, held, onClose }: { readonly run: Run; readonly held: HeldRun; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [password, setPassword] = useState("");
	const field = useRef<HTMLInputElement>(null);
	useEffect(() => field.current?.focus(), []);
	const send = (event: FormEvent) => {
		event.preventDefault();
		if (password === "") return;
		setPassword("");
		void action.run((ctx) => held.plain.password({ run: run.run, question: run.question, password }, ctx));
	};
	return (
		<form onSubmit={send} style={SHEET_BODY}>
			{run.again ? <ErrorLine text={t("rootAgain")} /> : null}
			<pre data-sysop-root-asks="" style={PRINTED}>
				{run.text}
			</pre>
			<Field.Root>
				<Field.Label>{t("rootPassword")}</Field.Label>
				<Input
					autoComplete="off"
					data-sysop-root-password=""
					disabled={action.pending}
					onValueChange={(value: string) => setPassword(value)}
					ref={field}
					type="password"
					value={password}
				/>
				<Field.Description>{t("rootPasswordHelp")}</Field.Description>
			</Field.Root>
			{action.error === undefined ? null : <ErrorLine text={action.error} />}
			<div style={ROW}>
				<Button hierarchy="secondary" onClick={onClose} type="button">
					{t("rootCancel")}
				</Button>
				<Button data-sysop-root-send="" disabled={password === ""} pending={action.pending} type="submit">
					{t("rootContinue")}
				</Button>
			</div>
		</form>
	);
}

function Ended({ title, text, onClose }: { readonly title: string; readonly text: string; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	return (
		<>
			<Text aria-live="polite">{title}</Text>
			{text === "" ? null : (
				<pre data-sysop-root-said="" style={PRINTED}>
					{text}
				</pre>
			)}
			<div style={ROW}>
				<Button data-sysop-root-close="" onClick={onClose}>
					{t("rootClose")}
				</Button>
			</div>
		</>
	);
}
