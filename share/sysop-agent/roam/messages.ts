import { sysopPlugin } from "./plugin.ts";

export const messages = sysopPlugin.messages({
	en: {
		kindTitle: "sysop rules",
		note: "Agents can read the sysop instructions kept on this computer.",
		hidden: "Disabled here: agents here and below can't read the sysop instructions.",
		read: "Read sysop instructions",
	},
	de: {
		kindTitle: "sysop-Regeln",
		note: "Agenten können die sysop-Anleitungen auf diesem Computer lesen.",
		hidden: "Hier deaktiviert: Agenten hier und darunter können die sysop-Anleitungen nicht lesen.",
		read: "sysop-Anleitungen lesen",
	},
});
