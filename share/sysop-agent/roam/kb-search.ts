// How `kb` is run on a machine, and what it answers.
import { FIND_PROJECT } from "./project-probe.ts";

/**
 * Finds the project around the working folder and searches its bundle for `$1`. The text is an argument, never part of
 * the script. Prints the bundle's folder, then kb's JSON. Exit 3: no project.
 */
export const SEARCH = `${FIND_PROJECT}
[ -n "$dir" ] || exit 3
printf '%s\\n' "$dir/bundle"
cd "$dir" && OKF_BUNDLE="$dir/bundle" exec kb scan --json "--grep=$1"`;
export const NO_PROJECT = 3;

/** What `SEARCH` printed: the bundle's folder, and the concepts' names and paths below it. */
export function foundOf(output: string): { bundle: string; concepts: { path: string; title: string }[] } {
	const end = output.indexOf("\n");
	const answer = JSON.parse(output.slice(end + 1)) as { concepts?: unknown };
	if (!Array.isArray(answer?.concepts)) throw new Error("kb answered no list of concepts");
	const concepts = answer.concepts.map((concept: { path?: unknown; title?: unknown }) => {
		if (typeof concept?.path !== "string") throw new Error("kb answered a concept without a path");
		const { path, title } = concept;
		return { path, title: typeof title === "string" && title.trim() !== "" ? title : path };
	});
	return { bundle: output.slice(0, end), concepts };
}
