// Searching a machine's knowledge bundle, for every facet: the call the Knowledge tab makes. The machine's own `kb`
// searches; nothing is read or kept here.
import { arr, bool, lit, method, nul, obj, oneOf, Server, type Static, str, union, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { sysopPlugin } from "./plugin.ts";

/** The longest search text. */
export const QUERY_MAX = 200;

/** The concepts found, in kb's order; or that the folder is in no sysop project. */
export const Found = union([
	obj({ kind: lit("no-project") }),
	/** `bundle`: the bundle's folder, which the concepts' paths are below. */
	obj({ kind: lit("found"), bundle: str(), concepts: arr(obj({ path: str(), title: str() })) }),
]);
export type Found = Static<typeof Found>;

/**
 * How far to trust a concept, as the machine's kb judges it: its status, its trust tier, whether it is out of date, and
 * when it last changed as its frontmatter has it (`null`: not said).
 */
export const Facts = obj({
	status: str(),
	trust: oneOf("human-reviewed", "machine-confirmed", "unverified"),
	stale: bool(),
	changed: union([str(), nul()]),
});
export type Facts = Static<typeof Facts>;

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
		 * all), and which are of one of `types` (none given: of any).
		 */
		search: method(
			obj({
				folder: str({ min: 1, max: 4096 }),
				query: str({ max: QUERY_MAX }),
				types: arr(str({ max: 200 }), { max: 100 }),
			}),
			Found,
		),
		/** The folder of the project around `folder`; `null` in none. */
		project: method(obj({ folder: str({ min: 1, max: 4096 }) }), union([str(), nul()])),
		/** The types the bundle around `folder` has, by name; none in no project. */
		types: method(obj({ folder: str({ min: 1, max: 4096 }) }), arr(str())),
		/** The facts of the page `path` below the bundle around `folder`; `null` for a page that is no concept (an index). */
		facts: method(obj({ folder: str({ min: 1, max: 4096 }), path: str({ min: 1, max: 4096 }) }), union([Facts, nul()])),
	},
});
