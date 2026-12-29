// The Knowledge tab of a session's area: the search, or a page (its machine and full path), which the address carries.
import { checkValue, pathSegments, segmentsPath } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { plugin, type RouteShape } from "@earendil-works/pi-roam/v1/web";

/** A file on a machine, by its full path. */
export type PageSpot = { readonly machine: MachineId; readonly path: string };

export const KnowledgePane = plugin("sysop.roam").sidePart<PageSpot | undefined>("knowledge");

export const knowledgeRoute: RouteShape<PageSpot | undefined> = {
	parse: ([machine, ...names]) => {
		if (machine === undefined) return { value: undefined, inner: [] };
		if (checkValue(MachineId, machine) !== undefined) return undefined;
		const path = segmentsPath(names);
		return path === undefined ? undefined : { value: { machine: machine as MachineId, path }, inner: [] };
	},
	format: (spot) => (spot === undefined ? [] : [spot.machine, ...pathSegments(spot.path)]),
};
