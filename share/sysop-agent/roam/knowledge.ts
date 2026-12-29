// Searching a machine's knowledge bundle, for every facet: the call the Knowledge tab makes. The machine's own `kb`
// searches; nothing is read or kept here.
import { arr, lit, method, obj, Server, type Static, str, union, WorkspaceId } from "@earendil-works/pi-roam/v1";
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

/** The bundles on machine `machine`, for a person who may use it in `workspace`. */
export const Knowledge = sysopPlugin.remote("knowledge", {
	version: 1,
	params: { workspace: WorkspaceId, machine: MachineId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		/** Concepts of the project around `folder` whose ID, frontmatter or text contains `query`, in any case. */
		search: method(obj({ folder: str({ min: 1, max: 4096 }), query: str({ min: 1, max: QUERY_MAX }) }), Found),
	},
});
