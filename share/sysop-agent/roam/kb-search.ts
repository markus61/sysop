// How `kb` is run on a machine, and what it answers.
import { type Facts, isFinding, type Pick, type State } from "./knowledge.ts";
import { FIND_PROJECT } from "./project-probe.ts";
import { REVIEWERS } from "./sign-off.ts";

const IN_PROJECT = `${FIND_PROJECT}
[ -n "$dir" ] || exit 3`;
const LIST = `printf '%s\\n' "$dir/bundle" "$(id -un)"
cd "$dir" && OKF_BUNDLE="$dir/bundle" exec kb scan --json \${1+"--grep=$1"}`;

/**
 * Finds the project around the working folder and lists its concepts, with `$1` only those containing it. The text is an
 * argument, never part of the script. Prints the bundle's folder, the account it runs as, then kb's JSON. Exit 3: no project.
 */
export const SCAN = `${IN_PROJECT}
${LIST}`;
/** Prints who signed page `$1` off (`REVIEWERS`), then what `SCAN` prints for the whole bundle. */
export const FACTS = `${IN_PROJECT}
${REVIEWERS}
shift
${LIST}`;
export const NO_PROJECT = 3;

/** Prints the folder of the project around the working folder. Exit 3: no project. */
export const PROJECT = `${FIND_PROJECT}
[ -n "$dir" ] || exit 3
printf '%s\\n' "$dir"`;

/** The concepts `SCAN` printed, as kb describes them. */
function scanned(output: string): Record<string, unknown>[] {
	const answer = JSON.parse(output.split("\n").slice(2).join("\n")) as { concepts?: unknown };
	if (!Array.isArray(answer?.concepts)) throw new Error("kb answered no list of concepts");
	return answer.concepts;
}

/** The facts of the concept at `path` in what `FACTS` printed; `null` when kb knows none there. */
export function factsOf(printed: string, path: string): Facts | null {
	const cut = printed.indexOf("\n");
	const reviewers = JSON.parse(printed.slice(0, cut)) as string[];
	const output = printed.slice(cut + 1);
	const concept = scanned(output).find((each) => each?.path === path);
	if (concept === undefined) return null;
	const { type, tags, status, trust, stale, generated_at: changed } = concept;
	if (typeof status !== "string" || typeof stale !== "boolean" || !isTrust(trust))
		throw new Error("kb described a concept in a way this plugin doesn't know");
	const signer = output.split("\n", 2)[1]!;
	return { type: String(type), open: isFinding(String(type)) && isIn(tags, "open"), status, trust, stale, changed: typeof changed === "string" ? changed : null, signer, reviewers };
}

/** Whether a finding with `tags` is in `state`. */
const isIn = (tags: unknown, state: State) =>
	Array.isArray(tags) && tags.some((tag) => String(tag).toLowerCase() === state);

const isTrust = (value: unknown): value is Facts["trust"] =>
	value === "human-reviewed" || value === "machine-confirmed" || value === "unverified";

/** The types of the concepts `SCAN` printed, each once, by name. */
export function typesOf(output: string): string[] {
	const types = scanned(output).flatMap(({ type }) => (typeof type === "string" && type !== "" ? [type] : []));
	return [...new Set(types)].sort((a, b) => a.localeCompare(b, "en"));
}

/**
 * What `SCAN` printed: the bundle's folder, and the names and paths below it of the concepts one of `picks` takes
 * (none given: of all). kb itself takes one type and one tag only.
 */
export function foundOf(output: string, picks: readonly Pick[]): { bundle: string; concepts: { path: string; title: string }[] } {
	const wanted = scanned(output).filter(({ type, tags }) => {
		return picks.length === 0 || picks.some((pick) => pick.type === type && (!pick.state || isIn(tags, pick.state)));
	});
	const concepts = wanted.map((concept) => {
		if (typeof concept?.path !== "string") throw new Error("kb answered a concept without a path");
		const { path, title } = concept;
		return { path, title: typeof title === "string" && title.trim() !== "" ? title : path };
	});
	return { bundle: output.slice(0, output.indexOf("\n")), concepts };
}
