// Searching a machine's knowledge bundle, for every facet: the call the Knowledge tab makes. The machine's own `kb`
// searches; nothing is kept here. Its one write is a person's sign-off of a page (`sign-off.ts`).
import { arr, bool, lit, method, nul, obj, oneOf, opt, Server, type Static, str, union, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FILES_TEXT_MAX } from "@earendil-works/pi-roam/v1/files";
import { sysopPlugin } from "./plugin.ts";

/** The longest search text. */
export const QUERY_MAX = 200;

/** The states of a finding: a tag each, as `kb findings` reads them. */
export const STATES = ["open", "accepted", "resolved"] as const;
export type State = (typeof STATES)[number];

/** The type of the concepts that have a state. */
export const isFinding = (type: string) => type.toLowerCase() === "finding";

/** What a search is kept to: a type, or the findings in one state. */
export const Pick = obj({ type: str({ max: 200 }), state: opt(oneOf(...STATES)) });
export type Pick = Static<typeof Pick>;

/** The concepts found, in kb's order; or that the folder is in no sysop project. */
export const Found = union([
	obj({ kind: lit("no-project") }),
	/** `bundle`: the bundle's folder, which the concepts' paths are below. */
	obj({ kind: lit("found"), bundle: str(), concepts: arr(obj({ path: str(), title: str() })) }),
]);
export type Found = Static<typeof Found>;

/**
 * What a concept is (its type) and how far to trust it, as the machine's kb judges it: its status, its trust tier, whether it is out of date, and
 * when it last changed as its frontmatter has it (`null`: not said). `signer`: the account on the machine a sign-off is by.
 * `open`: whether it is an open finding. `reviewers`: the people who signed its current text off, by the name after `human:`.
 */
export const Facts = obj({
	type: str(),
	status: str(),
	trust: oneOf("human-reviewed", "machine-confirmed", "unverified"),
	stale: bool(),
	changed: union([str(), nul()]),
	signer: str(),
	reviewers: arr(str()),
	open: bool(),
});
export type Facts = Static<typeof Facts>;

/** Whether a concept waits for a person's sign-off: none has reviewed its current text, and it isn't retired. */
export const needsSignOff = ({ status, trust }: Facts) => trust !== "human-reviewed" && status !== "deprecated";

/**
 * What became of a sign-off: `signed`; or nothing written, as the page is no longer the text the person read
 * (`changed`), says it changed later than now (`future`), or has frontmatter that can't be added to (`unsupported`).
 */
export const SignedOff = oneOf("signed", "changed", "future", "unsupported");
export type SignedOff = Static<typeof SignedOff>;

/** The bundles on machine `machine`, for a person who may use it in `workspace`. */
export const Knowledge = sysopPlugin.remote("knowledge", {
	version: 1,
	params: { workspace: WorkspaceId, machine: MachineId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		/**
		 * Concepts of the project around `folder` whose ID, frontmatter or text contains `query`, in any case ("" for
		 * all), and which one of `picks` takes (none given: any).
		 */
		search: method(
			obj({
				folder: str({ min: 1, max: 4096 }),
				query: str({ max: QUERY_MAX }),
				picks: arr(Pick, { max: 100 }),
			}),
			Found,
		),
		/** The folder of the project around `folder`; `null` in none. */
		project: method(obj({ folder: str({ min: 1, max: 4096 }) }), union([str(), nul()])),
		/** The types the bundle around `folder` has, by name; none in no project. */
		types: method(obj({ folder: str({ min: 1, max: 4096 }) }), arr(str())),
		/** The facts of the page `path` below the bundle around `folder`; `null` for a page that is no concept (an index). */
		facts: method(obj({ folder: str({ min: 1, max: 4096 }), path: str({ min: 1, max: 4096 }) }), union([Facts, nul()])),
		/** Signs the page `path` below the bundle around `folder` off, as the machine's account; `text`: what the person read. */
		signOff: method(
			obj({
				folder: str({ min: 1, max: 4096 }),
				path: str({ min: 1, max: 4096 }),
				text: str({ max: FILES_TEXT_MAX }),
			}),
			SignedOff,
		),
	},
});
