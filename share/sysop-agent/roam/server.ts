import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { RULES_SWITCHES, RulesKind } from "./contract.ts";
import { sysopPlugin } from "./plugin.ts";

const RulesSwitches = sysopPlugin.thingValue(RulesKind, "switches", switchesValue(RULES_SWITCHES));

export default defineFacet((host) => {
	serveToolSwitches(host, RulesKind, RULES_SWITCHES, RulesSwitches);
});
