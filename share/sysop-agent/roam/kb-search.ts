// How `kb` is run on a machine, and what it answers.
import type { Facts } from "./knowledge.ts";
import { FIND_PROJECT } from "./project-probe.ts";

/**
 * Finds the project around the working folder and lists its concepts, with `$1` only those containing it. The text is an
 * argument, never part of the script. Prints the bundle's folder, then kb's JSON. Exit 3: no project.
 */
export const SCAN = `${FIND_PROJECT}
[ -n "$dir" ] || exit 3
printf '%s\\n' "$dir/bundle"
cd "$dir" && OKF_BUNDLE="$dir/bundle" exec kb scan --json \${1+"--grep=$1"}`;
export const NO_PROJECT = 3;

/** Prints the folder of the project around the working folder. Exit 3: no project. */
export const PROJECT = `${FIND_PROJECT}
[ -n "$dir" ] || exit 3
printf '%s\\n' "$dir"`;

/** The concepts `SCAN` printed, as kb describes them. */
function scanned(output: string): Record<string, unknown>[] {
	const answer = JSON.parse(output.slice(output.indexOf("\n") + 1)) as { concepts?: unknown };
	if (!Array.isArray(answer?.concepts)) throw new Error("kb answered no list of concepts");
	return answer.concepts;
}

/** The facts of the concept at `path` in what `SCAN` printed; `null` when kb knows none there. */
export function factsOf(output: string, path: string): Facts | null {
	const concept = scanned(output).find((each) => each?.path === path);
	if (concept === undefined) return null;
	const { status, trust, stale, generated_at: changed } = concept;
	if (typeof status !== "string" || typeof stale !== "boolean" || !isTrust(trust))
		throw new Error("kb described a concept in a way this plugin doesn't know");
	return { status, trust, stale, changed: typeof changed === "string" ? changed : null };
}

const isTrust = (value: unknown): value is Facts["trust"] =>
	value === "human-reviewed" || value === "machine-confirmed" || value === "unverified";

/** The types of the concepts `SCAN` printed, each once, by name. */
export function typesOf(output: string): string[] {
	const types = scanned(output).flatMap(({ type }) => (typeof type === "string" && type !== "" ? [type] : []));
	return [...new Set(types)].sort((a, b) => a.localeCompare(b, "en"));
}

/**
 * What `SCAN` printed: the bundle's folder, and the names and paths below it of the concepts of one of `types` (none
 * given: of any). kb itself takes one type only.
 */
export function foundOf(output: string, types: readonly string[]): { bundle: string; concepts: { path: string; title: string }[] } {
	const wanted = scanned(output).filter(({ type }) => types.length === 0 || types.some((each) => each === type));
	const concepts = wanted.map((concept) => {
		if (typeof concept?.path !== "string") throw new Error("kb answered a concept without a path");
		const { path, title } = concept;
		return { path, title: typeof title === "string" && title.trim() !== "" ? title : path };
	});
	return { bundle: output.slice(0, output.indexOf("\n")), concepts };
}
