import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { BuildIcon, CheckRow, DescriptionIcon, SearchIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { FixPromptKind, RULES_SWITCHES, RulesKind } from "./contract.ts";
import { KnowledgePane, knowledgeRoute } from "./contract.web.ts";
import { FIX_PROMPT_READ, FixPromptMake, FixPromptSettings } from "./fix-prompt-settings.tsx";
import { KnowledgeTab } from "./knowledge-tab.tsx";
import { messages } from "./messages.ts";
import { OpenPages } from "./open-pages.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(SessionParts, [
		sidePart({
			token: KnowledgePane,
			title: messages.message("knowledge"),
			icon: SearchIcon,
			component: KnowledgeTab,
			route: knowledgeRoute,
			commands: OpenPages,
			keepMounted: true, // the search stays while another tab shows
		}),
	]);
	thingPage(self, FixPromptKind, {
		title: messages.message("fixPrompt"),
		icon: BuildIcon,
		views: [],
		configuration: true,
		make: { component: FixPromptMake },
		settings: { component: FixPromptSettings, read: FIX_PROMPT_READ },
		hiddenLine: messages.message("fixPromptHidden"),
	});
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
