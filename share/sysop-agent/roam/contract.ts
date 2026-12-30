// The plugin's things: the sysop rules as an agent tool, and the prompt of a finding's Fix button. Pi Roam seeds one of
// each at Global; a place can disable or override it.
import { admin, editor, method, obj, opt, str, viewer } from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { FIX_PROMPT_MAX } from "./fix-prompt.ts";
import { messages } from "./messages.ts";
import { sysopPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

export const RULES_SWITCHES = ["read"] as const;

export const RulesKind = sysopPlugin.thing("rules", toolSwitches(RULES_SWITCHES, "sysop rules"));

const FixText = str({ max: FIX_PROMPT_MAX });

/**
 * The prompt a finding's Fix button starts a session with (`fix-prompt.ts` says what is filled in). It instructs agents,
 * so people change it at Editor, agents only at Admin, as Pi Roam's own instructions.
 */
export const FixPromptKind = sysopPlugin.thing("fix-prompt", {
	version: 1,
	make: { atLeast: { people: editor, agents: admin } },
	override: true,
	state: { text: FixText },
	methods: {
		/** Replaces the text; a blank one brings the built-in text back. */
		set: method(obj({ text: FixText })),
	},
	ticks: {
		read: { label: messages.message("fixPromptRead"), gives: ["text"], atLeast: viewer },
		edit: { label: messages.message("fixPromptEdit"), gives: ["read", "set"], atLeast: { people: editor, agents: admin } },
	},
	/** The text to start with; the built-in one when left out. */
	input: obj({ text: opt(FixText) }),
	seed: { name: "Fix prompt", input: {} },
});
