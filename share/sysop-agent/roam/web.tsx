import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, DescriptionIcon, SearchIcon } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { RULES_SWITCHES, RulesKind } from "./contract.ts";
import { KnowledgePane } from "./contract.web.ts";
import { KnowledgeTab } from "./knowledge-tab.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(SessionParts, [
		sidePart({
			token: KnowledgePane,
			title: messages.message("knowledge"),
			icon: SearchIcon,
			component: KnowledgeTab,
			keepMounted: true, // the search stays while another tab shows
		}),
	]);
	switchesPage(self, RulesKind, {
		makeRow: CheckRow,
		title: messages.message("kindTitle"),
		icon: DescriptionIcon,
		switches: RULES_SWITCHES,
		note: messages.message("note"),
		hiddenLine: messages.message("hidden"),
		labels: { read: { label: messages.message("read") } },
	});
});
