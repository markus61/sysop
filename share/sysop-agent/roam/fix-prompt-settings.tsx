// The Fix prompt in a place's Settings: its text with a Save, and the form for one that overrides it at a place.
import { Button, Field, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import type { ThingId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	type MakeProps,
	type ThingSettingsProps,
	useAction,
	useMakeState,
	useMessages,
	useOverriddenStart,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { FixPromptKind } from "./contract.ts";
import { DEFAULT_FIX_PROMPT, FIX_PROMPT_MAX } from "./fix-prompt.ts";
import { messages } from "./messages.ts";

export const FIX_PROMPT_READ = ["text"] as const;

export function FixPromptSettings({ held, readOnly }: ThingSettingsProps<typeof FixPromptKind, typeof FIX_PROMPT_READ>) {
	const { t } = useMessages(messages);
	const { text } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	// What was typed and isn't saved yet.
	const [draft, setDraft] = useState<string>();
	if (edit === undefined) return <Text style={{ whiteSpace: "pre-wrap" }}>{text}</Text>;
	const save = async () => {
		if (draft === undefined) return;
		const result = await action.run((ctx) => edit.set({ text: draft }, ctx));
		if (result.kind === "done") setDraft((now) => (now === draft ? undefined : now));
	};
	return (
		<Stack align="stretch" gap="xSmall">
			<PromptField onChange={setDraft} text={draft ?? text} />
			<ErrorLine text={action.error} />
			<Stack align="end">
				<Button
					data-sysop-fix-prompt-save=""
					disabled={draft === undefined || draft === text}
					onClick={() => void save()}
					pending={action.pending}
				>
					{t("save")}
				</Button>
			</Stack>
		</Stack>
	);
}

type Props = MakeProps<{ readonly text: string }>;

export function FixPromptMake({ overrides, ...props }: Props) {
	return overrides === undefined ? (
		<MakeForm {...props} start={DEFAULT_FIX_PROMPT} />
	) : (
		<FromAbove {...props} thing={overrides} />
	);
}

/** The form starting from the text it overrides. */
function FromAbove({ thing, ...props }: Props & { readonly thing: ThingId }) {
	const { workspace } = props;
	const { start } = useOverriddenStart(FixPromptKind, workspace, thing, FIX_PROMPT_READ, ({ text }) => text, DEFAULT_FIX_PROMPT);
	return start === undefined ? null : <MakeForm {...props} start={start} />;
}

function MakeForm({ onState, start, blocked, prefill }: Props & { readonly start: string }) {
	const [text, setText] = useState(prefill?.text ?? start);
	useMakeState(onState, () => ({ kind: "ready", input: { text } }), [text]);
	return <PromptField disabled={blocked} onChange={setText} text={text} />;
}

function PromptField({
	text,
	onChange,
	disabled,
}: {
	readonly text: string;
	readonly onChange: (text: string) => void;
	readonly disabled?: boolean;
}) {
	const { t } = useMessages(messages);
	return (
		<Field.Root>
			<Field.Label>{t("fixPromptText")}</Field.Label>
			<TextArea
				data-sysop-fix-prompt=""
				disabled={disabled}
				maxLength={FIX_PROMPT_MAX}
				onValueChange={(value: string) => onChange(value)}
				rows={6}
				value={text}
			/>
			<Field.Description>{t("fixPromptHelp")}</Field.Description>
		</Field.Root>
	);
}
