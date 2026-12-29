// The sysop rules as an agent tool. Pi Roam seeds one at Global; a place can disable or override it.
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { sysopPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

export const RULES_SWITCHES = ["read"] as const;

export const RulesKind = sysopPlugin.thing("rules", toolSwitches(RULES_SWITCHES, "sysop rules"));
