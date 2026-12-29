// A page of a bundle as the Knowledge tab shows it: its text without the frontmatter, its footnotes, its links.

/** The page's title from its frontmatter (`undefined`: none on one line), and its Markdown without the frontmatter. */
export function pageOf(text: string): { readonly title: string | undefined; readonly body: string } {
	const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
	const end = lines[0] === "---" ? lines.indexOf("---", 1) : -1;
	if (end === -1) return { title: undefined, body: withFootnotes(lines) };
	const title = lines.slice(1, end).find((line) => line.startsWith("title:"));
	return { title: title && plainValue(title.slice("title:".length).trim()), body: withFootnotes(lines.slice(end + 1)) };
}

/** A YAML value written on one line; none for a block or an empty one. */
function plainValue(value: string): string | undefined {
	if (/^".*"$/.test(value)) {
		try {
			return JSON.parse(value) as string;
		} catch {
			return value.slice(1, -1);
		}
	}
	if (/^'.*'$/.test(value)) return value.slice(1, -1).replaceAll("''", "'");
	return value === "" || /^[|>]/.test(value) ? undefined : value.replace(/\s+#.*$/, "");
}

/**
 * Footnotes as numbers, which Pi Roam's Markdown has no syntax for: `[^id]` a raised number, `[^id]: text` a paragraph
 * starting with it. Code stays as written.
 */
function withFootnotes(lines: readonly string[]): string {
	const numbers = new Map<string, number>();
	const mark = (id: string) => {
		if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
		return `<sup>${numbers.get(id)}</sup>`;
	};
	let fence: string | undefined;
	return lines
		.map((line) => {
			const edge = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
			if (fence !== undefined) {
				if (edge?.startsWith(fence)) fence = undefined;
				return line;
			}
			if (edge !== undefined) {
				fence = edge;
				return line;
			}
			const note = /^\[\^([^\]\s]+)\]:\s*/.exec(line);
			const start = note === null ? "" : `\n${mark(note[1]!)} `;
			// Code spans are kept: every second piece of the split is one.
			const pieces = line.slice(note?.[0].length ?? 0).split(/(`+[^`]*`+)/);
			return start + pieces.map((piece, i) => (i % 2 ? piece : piece.replace(/\[\^([^\]\s]+)\]/g, (_, id) => mark(id)))).join("");
		})
		.join("\n");
}

/**
 * The page a link on page `from` leads to, both as paths below the bundle: `/x.md` from the bundle's root, others from
 * the page's folder, a folder its `index.md`. None for a link that leaves the bundle or names no page.
 */
export function linkedPage(from: string, link: string): string | undefined {
	let path = link.replace(/[?#].*$/s, "");
	if (path === "") return undefined;
	try {
		path = decodeURIComponent(path);
	} catch {
		return undefined;
	}
	if (path.endsWith("/")) path += "index.md";
	if (!path.endsWith(".md")) return undefined;
	const names = path.startsWith("/") ? [] : from.split("/").slice(0, -1);
	for (const name of path.split("/")) {
		if (name === "" || name === ".") continue;
		if (name !== "..") names.push(name);
		else if (names.pop() === undefined) return undefined;
	}
	return names.join("/");
}
