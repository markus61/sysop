// The prompt the Fix button of an open finding starts a session with: the text people configure, and how it is filled in.

/** The text while nobody wrote another one. */
export const DEFAULT_FIX_PROMPT = "Please sysop fix finding {finding}";
/** The longest text. */
export const FIX_PROMPT_MAX = 20_000;

/** `text` for the finding in file `finding` (below the project) with title `title`: each `{finding}` and `{title}` filled in. */
export function fixPrompt(text: string, finding: string, title: string): string {
	// In one pass: braces in a title stay as they are.
	return text.replace(/\{(finding|title)\}/g, (_, name) => (name === "finding" ? finding : title));
}
