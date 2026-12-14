// What a check before pandoc runs needs to know about citations.
//
// `pandoc/wikilink-citations.lua` is the only place that decides which links
// cite. A plugin runs it first, with a report (`checkArgs`), and sorts what
// it reports here: links to papers whose key the bibliography lacks, and links
// to no note whose name isn't a key either. Links to notes of your own are
// words by design, and never listed. What the dialog that asks about the rest
// says is here too, so it says the same in every plugin.

/**
 * A wikilink target without its heading or block reference, or the `\` that
 * Obsidian leaves at its end when it escapes the alias's pipe in a table cell,
 * as the filter's `link` drops it.
 */
export function linkpathOf(target: string): string {
	return target.replace(/[#^].*$/, '').replace(/\\$/, '');
}

/** A note's properties as a record, or none for what isn't one. */
export function propertiesOf(frontmatter: unknown): Record<string, unknown> {
	return frontmatter !== null && typeof frontmatter === 'object' ? (frontmatter as Record<string, unknown>) : {};
}

/** A property's value as text, trimmed, or null when it's empty or isn't text. */
export function textOf(value: unknown): string | null {
	return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** A note's citation key, from the named frontmatter property, or null when it has none. */
export function propertyKey(frontmatter: unknown, property: string): string | null {
	return textOf(propertiesOf(frontmatter)[property]);
}

/** What the filter reports: each wikilink it turned into words, by its linkpath and the key it was read as, and every key it read. */
export interface LostReport {
	lost: { target: string; key: string }[];
	keys: string[];
}

/** What a report that isn't the filter's says: the check can't pass on it. */
const MALFORMED_REPORT = "The check for lost citations got a report from pandoc that isn't in the shape it should be, so it can't say which citations would be lost. This is a bug. Please open an issue.";

/**
 * The filter's report, from its JSON. An empty list comes as `{}` from
 * pandoc's JSON, and reads as none. Anything else not in the shape the filter
 * writes is a bug, and throws: a check that passed on it would let lost
 * citations through without a word.
 */
export function readLostReport(json: string): LostReport {
	let parsed: unknown;
	try {
		parsed = JSON.parse(json);
	} catch {
		throw new Error(MALFORMED_REPORT);
	}
	if (parsed === null || typeof parsed !== 'object') throw new Error(MALFORMED_REPORT);
	const { lost, keys } = parsed as Record<string, unknown>;
	const empty = (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0;
	const list = (value: unknown) => (empty(value) ? [] : Array.isArray(value) ? (value as unknown[]) : null);
	const entries = list(lost);
	const read = list(keys);
	if (entries === null || read === null || !read.every((key) => typeof key === 'string')) throw new Error(MALFORMED_REPORT);
	return {
		lost: entries.map((entry) => {
			const { target, key } = (entry ?? {}) as Record<string, unknown>;
			if (typeof target !== 'string' || typeof key !== 'string') throw new Error(MALFORMED_REPORT);
			return { target, key };
		}),
		keys: read,
	};
}

/**
 * The filter's report, from pandoc's JSON output of the check: the text the
 * filter put in the document's metadata, or null when there's none, which is
 * a bug.
 */
export function reportIn(ast: string): string | null {
	try {
		const report = (JSON.parse(ast) as { meta?: Record<string, { t?: unknown; c?: unknown }> }).meta?.['citation-report'];
		return report?.t === 'MetaString' && typeof report.c === 'string' ? report.c : null;
	} catch {
		return null;
	}
}

/** The citations about to be lost, each key once, in order. */
export interface Lost {
	/** Links to paper notes whose key the bibliography lacks: usually a key Better BibTeX changed. */
	papers: string[];
	/**
	 * Links to no note at all whose name isn't a key either: a paper cited by
	 * its key before the auto-export added it, or a note not written yet whose
	 * name is one word.
	 */
	unresolved: string[];
}

/** What a linkpath is in the vault: a paper note, by its key, another note or file, or nothing. */
export type LinkKind = { kind: 'paper'; key: string } | { kind: 'note' } | null;

/**
 * The report sorted, by what each lost link's linkpath is in the vault
 * (`linkOf`, from `prepare`), asked of every link the filter reports, so a
 * link the scan before pandoc read otherwise is still listed. A paper note is
 * listed by its key property; a note of your own never; a link to nothing by
 * the key it was read as, unless that has a space: `[[Situated knowledge]]`
 * is a note not written yet, since no key has one, and listing it on every
 * export would teach people to look past the list.
 */
export function lostCitations(report: LostReport, linkOf: (linkpath: string) => LinkKind): Lost {
	const papers = new Set<string>();
	const unresolved = new Set<string>();
	for (const { target, key } of report.lost) {
		if (target === '') continue;
		const link = linkOf(target);
		if (link?.kind === 'paper') papers.add(link.key);
		else if (link === null && !/[ \t\n\v\f\r]/.test(key)) unresolved.add(key);
	}
	return { papers: [...papers].sort(), unresolved: [...unresolved].sort() };
}

/**
 * The key in the bibliography that a missing one most likely was, or null:
 * the nearest by edits, two at most, ignoring case. A key Better BibTeX
 * changed usually gained a letter, `marsh2024` that became `marsh2024a`, so
 * of two as near, one that the missing key starts, or that starts it, comes
 * first: `marsh2023` is as near, and another paper. Then the first in order,
 * so the answer doesn't depend on the order of the bibliography.
 */
export function nearKey(key: string, keys: Iterable<string>): string | null {
	const wanted = key.toLowerCase();
	const rank = (candidate: string, distance: number) => {
		const lower = candidate.toLowerCase();
		return distance * 2 + (lower.startsWith(wanted) || wanted.startsWith(lower) ? 0 : 1);
	};
	let best: string | null = null;
	let bestRank = Infinity;
	for (const candidate of keys) {
		if (Math.abs(candidate.length - wanted.length) > 2) continue;
		const distance = edits(wanted, candidate.toLowerCase(), 2);
		if (distance > 2) continue;
		const ranked = rank(candidate, distance);
		if (ranked < bestRank || (ranked === bestRank && best !== null && candidate < best)) {
			best = candidate;
			bestRank = ranked;
		}
	}
	return best;
}

/** The edits that make `a` into `b`, or `max + 1` once there are more than `max`. */
function edits(a: string, b: string, max: number): number {
	let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		for (let j = 1; j <= b.length; j++) {
			row.push(Math.min((previous[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)));
		}
		if (Math.min(...row) > max) return max + 1;
		previous = row;
	}
	return Math.min(previous[b.length] ?? max + 1, max + 1);
}

/** A piece of what a dialog says: words, or a key, which it shows as code. */
export type Said = string | { code: string };

/** One kind of lost link in the dialog: what is said before the list, the list, and why it happens. */
export interface LostSection {
	says: string;
	/** Each link: its key, and the key it most likely was, when there's one. */
	items: Said[][];
	why: string;
}

/** What the dialog before a run says about the citations about to be lost. */
export interface LostDialog {
	title: string;
	/** How many links are about to be lost. */
	count: number;
	sections: LostSection[];
	/** The button that goes on anyway. */
	button: string;
}

/**
 * What the dialog before a run says about the citations it's about to lose,
 * or null when there's nothing to ask about: none are lost, or there's no
 * bibliography, and every link is meant as its words. Every lost link is
 * asked about whenever there's a bibliography, so an empty one can't lose them
 * all without a word. `keys` are those the check read, for the key each link
 * most likely was (`nearKey`), since Better BibTeX changing one is the usual
 * reason. `bibliography` is its name, `library.bib`, as the dialog says it.
 * `verb` is what the command does, for the button, `Export`, and `shows` what
 * a lost link does in what it makes: "it'll export as plain text".
 */
export function lostDialog(lost: Lost, keys: readonly string[], bibliography: string | null, words: { verb: string; shows: string }): LostDialog | null {
	const count = lost.papers.length + lost.unresolved.length;
	if (bibliography === null || count === 0) return null;
	const { verb, shows } = words;
	const items = (missing: string[]): Said[][] =>
		missing.map((key) => {
			const near = nearKey(key, keys);
			return near === null ? [{ code: key }] : [{ code: key }, ' (did you mean ', { code: near }, '?)'];
		});
	const sections: LostSection[] = [];
	if (lost.papers.length > 0) {
		sections.push({
			says:
				lost.papers.length === 1
					? `This links to a paper that ${bibliography} doesn't have, so it'll ${shows} as plain text instead of a citation:`
					: `These link to papers that ${bibliography} doesn't have, so they'll ${shows} as plain text instead of citations:`,
			items: items(lost.papers),
			why: "Usually Better BibTeX changed the key, or its auto-export hasn't run since you added the paper.",
		});
	}
	if (lost.unresolved.length > 0) {
		sections.push({
			says:
				lost.unresolved.length === 1
					? `This doesn't link to a note, and ${bibliography} has no key by its name either. It'll ${shows} as plain text:`
					: `These don't link to a note, and ${bibliography} has no keys by their names either. They'll ${shows} as plain text:`,
			items: items(lost.unresolved),
			why: "A paper you cited by its key before Better BibTeX's auto-export added it ends up here. So does a link to a note you haven't written yet, when its name is one word.",
		});
	}
	return {
		title: count === 1 ? "A link isn't in the bibliography" : `${count} links aren't in the bibliography`,
		count,
		sections,
		button: `${verb} anyway`,
	};
}

/**
 * What to say under the citation key property setting when no note in the
 * vault has that property, or null when one does. Without it a link to a
 * paper note cites only by the note's name, so the setting is likely to be
 * misspelled, or the notes from somewhere that writes a property of its own.
 */
export function keyPropertyStatus(frontmatters: readonly unknown[], property: string): string | null {
	if (frontmatters.some((frontmatter) => propertyKey(frontmatter, property) !== null)) return null;
	return `No note in your vault has a ${property} property, so a link to a paper note only becomes a citation when the note is named for its key, and a key Better BibTeX changes isn't caught by the check for lost citations.`;
}
