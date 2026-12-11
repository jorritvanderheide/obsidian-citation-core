// Writing a citation, in the forms the filter reads.
//
// Due Credit's Insert citation, Add page to citation and Toggle author in
// citation write these. The link is to the paper: its note by name when it
// has one, so the link resolves in the vault, opens the paper on hover, and
// lands in its backlinks; otherwise the key itself, which cites just the same
// and resolves once the paper has a note named for it. A page goes in the
// label, around the name the way pandoc writes it around the key:
// `[[a|a, p. 4]]` is `[@a, p. 4]`, and `[[a|-a, p. 4]]` is `[-@a, p. 4]`. Not
// after `#`: Obsidian takes `[[a#p. 4]]` for a heading.

import { linkpathOf } from './citations';
import { segments } from './code';

/**
 * Every word that starts a locator: Better BibTeX's abbreviations, their
 * plurals, and the whole words. The filter reads a locator by the same words
 * and keeps its own copy, since it is Lua; `tests/writing.test.ts` holds the
 * two to one list.
 */
export const LOCATOR_TERMS = new Set(
	`p. pp. page pages
	ch. chap. chapter subch. subchapter
	sec. section subsec. subsection
	para. paragraph subpara. subparagraph
	fig. figure col. column l. ll. line
	n. note vol. volume no. issue
	art. article op. opus pt. part r. rule
	vrs. verse sv. sch. schedule tit. title
	book folio`.split(/\s+/),
);

/**
 * Whether the text reads as a locator: a number, `§`, or a locator word first,
 * as the filter's `as_locator` reads it. Trimmed of Lua's `%s` only, so a page
 * after a no-break space is no page to either.
 */
export function isLocator(text: string): boolean {
	const ref = text.replace(/^[ \t\n\v\f\r]+|[ \t\n\v\f\r]+$/g, '');
	if (/^\d/.test(ref) || ref.startsWith('§')) return true;
	const term = /^\p{L}+\.?/u.exec(ref)?.[0];
	return term !== undefined && LOCATOR_TERMS.has(term.toLowerCase());
}

/**
 * What someone typed for a page, as a locator. A bare number is a page, "4" or
 * "12-14", because that is nearly always what it is; anything else, "ch. 3"
 * or "§ 2", is already a locator and stays as typed.
 */
export function typedLocator(typed: string): string {
	const text = typed.trim();
	return /^\d/.test(text) ? `p. ${text}` : text;
}

/**
 * A citation of one work, by its note or its key, with the page someone typed,
 * if any, and with a `-` against the name when the author is left out. The
 * label names the note without its folder, `[[Literature/a|-a]]`, since the
 * filter finds the name in it only as a word of its own.
 */
export function citationLink(target: string, typed = '', author = true): string {
	const name = target.slice(target.lastIndexOf('/') + 1).replace(/\.md$/i, '');
	const page = typed.trim() === '' ? '' : `, ${typedLocator(typed)}`;
	return author && page === '' ? `[[${target}]]` : `[[${target}|${author ? '' : '-'}${name}${page}]]`;
}

/** A wikilink in a line of text, and where it sits. */
export interface LinkSpan {
	from: number;
	to: number;
	target: string;
	label: string | null;
}

/**
 * The wikilink the cursor is on, or has just finished typing.
 *
 * Just after `]]` counts, because that is where the cursor is when Obsidian's
 * own `[[` suggester has written the link. An embed is not a citation, so `![[`
 * is left.
 */
export function linkAt(line: string, ch: number): LinkSpan | null {
	for (const match of line.matchAll(/(!?)\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]/g)) {
		const from = match.index;
		const to = from + match[0].length;
		if (ch < from || ch > to) continue;
		if (match[1] || match[2] === undefined) return null;
		return { from, to, target: match[2], label: match[3] ?? null };
	}
	return null;
}

/** The name a link cites by: its target without a folder or a heading. */
export function linkName(link: LinkSpan): string {
	const target = link.target.replace(/#.*$/, '').trim();
	return target.split('/').pop() ?? target;
}

/**
 * Where a label repeats the name as a word, the way the filter's `spelled`
 * finds it: the index just past it, or -1. A `-` against the name, which
 * leaves the author out, still counts as the name standing alone.
 */
function pastName(label: string, name: string): number {
	for (let at = label.indexOf(name); at !== -1; at = label.indexOf(name, at + 1)) {
		const end = at + name.length;
		const start = label[at - 1] === '-' ? at - 1 : at;
		const before = start === 0 || /\s/.test(label[start - 1] ?? '');
		const after = end === label.length || /[\s,;]/.test(label[end] ?? '');
		if (before && after) return end;
	}
	return -1;
}

/**
 * The link rewritten to cite a page, read the way the filter reads it.
 *
 * A label that repeats the name keeps everything around it and has its page
 * replaced: `[[a|see a, p. 3, emphasis added]]` becomes `see a, p. 4, emphasis
 * added`. Any other label is yours, so it stays and the page goes after a
 * comma, which the filter reads too: `[[a|Marsh]]` becomes `Marsh, p. 4`, and
 * a page it had is replaced. Without a label the name is it. A heading after
 * `#` goes, because a citation with a page is not a link to a section.
 */
export function withPage(link: LinkSpan, typed: string): string {
	const target = link.target.replace(/#.*$/, '').trim();
	const name = linkName(link);
	const label = link.label ?? name;
	const at = typedLocator(typed);

	const end = pastName(label, name);
	if (end !== -1) {
		// A page already after the name goes, with any bare numbers that continue
		// it, "pp. 4, 6"; what follows that is the suffix, and stays.
		const rest = label.slice(end).replace(/^,\s*([^,]*)((?:,\s*\d[^,]*)*)/, (whole: string, first: string) => (isLocator(first) ? '' : whole));
		return `[[${target}|${label.slice(0, end)}, ${at}${rest}]]`;
	}

	const comma = label.indexOf(',');
	const own = comma !== -1 && isLocator(label.slice(comma + 1)) ? label.slice(0, comma) : label;
	return `[[${target}|${own.trim()}, ${at}]]`;
}

/**
 * The link with the author left out, or named again when it was: a `-`
 * against the name in its label, as `[-@a]` is in pandoc, for a sentence that
 * names the author already.
 *
 * A label that repeats the name keeps everything around it: `[[a|see a, p.
 * 4]]` becomes `see -a, p. 4`. Any other label is only what Obsidian shows,
 * and the filter reads nothing in it but a page, so it becomes the name, with
 * that page: `[[a|Marsh, p. 4]]` becomes `-a, p. 4`. A page after `#` moves
 * into the label, as it does for Add page to citation. Named again with
 * nothing else in the label, the link is just `[[a]]`.
 */
export function toggleAuthor(link: LinkSpan): string {
	const target = link.target.replace(/#.*$/, '').trim();
	const name = linkName(link);
	const heading = /#(.*)$/.exec(link.target)?.[1]?.trim() ?? '';
	let label = link.label ?? (isLocator(heading) ? `${name}, ${heading}` : name);

	const end = pastName(label, name);
	if (end === -1) {
		const comma = label.indexOf(',');
		const page = comma !== -1 && isLocator(label.slice(comma + 1)) ? label.slice(comma) : '';
		label = `-${name}${page}`;
	} else {
		const start = end - name.length;
		label = label[start - 1] === '-' ? label.slice(0, start - 1) + label.slice(start) : `${label.slice(0, start)}-${label.slice(start)}`;
	}
	return label === name ? `[[${target}]]` : `[[${target}|${label}]]`;
}

/** What a citation says around its key: the words before it, what comes after it, and whether the author is left out. */
export interface CitationReading {
	/** The words before the key, as in `[see @a]`, or empty. */
	prefix: string;
	/** What comes after the key, a page and anything else, as in `[@a, p. 4]`: `, p. 4`. Empty when there's none. */
	suffix: string;
	/** Whether a `-` against the key leaves the author out, as in `[-@a]`. */
	suppressed: boolean;
}

/** Lua's `%s`: what the filter reads as a space. */
const SPACE = '[ \\t\\n\\v\\f\\r]';

/**
 * Where a label repeats the name as a word, read as the filter's `spelled`
 * reads it: what comes before and after it, and whether a `-` is against it.
 * An `@` against the name is pandoc's habit, and says nothing more. Null when
 * the label doesn't repeat it.
 */
function spelled(label: string, name: string): CitationReading | null {
	if (name === '') return null;
	for (let at = label.indexOf(name); at !== -1; at = label.indexOf(name, at + 1)) {
		const end = at + name.length;
		let start = at;
		if (label[start - 1] === '@') start--;
		const suppressed = label[start - 1] === '-';
		if (suppressed) start--;
		const before = start === 0 || new RegExp(SPACE).test(label[start - 1] ?? '');
		const after = end === label.length || new RegExp(`${SPACE}|[,;]`).test(label[end] ?? '');
		if (before && after) {
			const prefix = label.slice(0, start).replace(new RegExp(`^${SPACE}+|${SPACE}+$`, 'g'), '');
			return { prefix, suffix: label.slice(end).replace(new RegExp(`${SPACE}+$`), ''), suppressed };
		}
	}
	return null;
}

/** The text trimmed as Lua's `%s` trims, when it reads as a locator, or null. */
function locator(text: string): string | null {
	return isLocator(text) ? text.replace(new RegExp(`^${SPACE}+|${SPACE}+$`, 'g'), '') : null;
}

/**
 * How the filter reads a link that cites `key`: the words around the key,
 * and whether the author is left out, as the filter's `link` reads them.
 *
 * A label that repeats the key, or the note's name, is read around it:
 * `[[a|see -a, p. 4]]` is `[see -@a, p. 4]`. Any other label is only what
 * Obsidian shows, apart from a page after its first comma: `[[a|Marsh, p. 4]]`
 * cites page 4. A page after `#` counts when the label gives none. Which links
 * cite is the filter's to say: this reads only a link already known to.
 *
 * Like the filter, it reads the label with each run of spaces as one, the way
 * pandoc hands it over. It reads the link as written, before an export takes
 * out comments. Whether a target's whole path is its name is guessed from the
 * key, where the filter knows every key in the bibliography, so the two can
 * differ for a key with a slash that a note's citation key property overrides.
 */
export function readCitation(target: string, written: string | null, key: string): CitationReading {
	// Trimmed as the filter's `linkpath_of` trims, no-break spaces too.
	const path = linkpathOf(target.replace(/\\$/, '')).trim();
	const whole = path.replace(/\.md$/, '').replace(/^@/, '');
	const name = whole === key ? whole : (path.split('/').pop() || path).replace(/\.md$/, '').replace(/^@/, '');
	const label = written === null ? null : written.replace(new RegExp(`${SPACE}+`, 'g'), ' ');
	const labelled = label !== null && label !== target.replace(/\\$/, '');

	let read: CitationReading | null = null;
	if (labelled) {
		read = spelled(label, key);
		if (read === null && name !== key) read = spelled(label, name);
		if (read === null && name === key && key.includes('/')) read = spelled(label, key.slice(key.lastIndexOf('/') + 1));
	}
	const reading = read ?? { prefix: '', suffix: '', suppressed: false };

	if (read === null && labelled) {
		const comma = label.indexOf(',');
		const page = comma === -1 ? null : locator(label.slice(comma + 1));
		if (page !== null) reading.suffix = `, ${page}`;
	}
	const heading = /#([^#^][^#]*)$/.exec(target.replace(/\\$/, ''))?.[1];
	const page = heading === undefined ? null : locator(heading);
	if (reading.suffix === '' && page !== null) reading.suffix = `, ${page}`;
	return reading;
}

/** A search for a work to cite, typed after `@`. */
export interface CiteQuery {
	/** Where in the line the search starts: its `@`, or the `-` before it. */
	from: number;
	/** What was typed after the `@`, up to a `#`; empty right after the `@`. */
	query: string;
	/** What was typed after the `#`, for a page, or empty. */
	page: string;
	/** False after `-@`, which leaves the author out, as `[-@key]` does in pandoc. */
	author: boolean;
}

/**
 * What someone is searching for when they type `@` to cite, or null when the
 * `@` before the cursor isn't one.
 *
 * The `@`, or `-@` for a citation without the author, starts a word, at the
 * start of the line or after a space. So an email address, a handle in a URL,
 * pandoc's own `[@key]`, and `(@key`, which would export in double
 * parentheses as a link, are left alone. A lone `@` is a search for anything,
 * with an empty `query`, so the list opens as the `@` is typed. A `#` after
 * the search starts a page, `@marsh#12`, the way Obsidian's
 * `[[marsh2024#p. 12]]` reads, once there is a search. The search stops at a
 * space.
 * Inside a wikilink, a backtick span or a fenced block it isn't a citation,
 * and neither is it after a backtick on the line that nothing closes yet,
 * which is a span still being typed. `textBefore` is the note up to the
 * cursor, asked for only when the line looks like a citation, since a long
 * note is read on every key.
 */
export function citeQuery(lineBefore: string, textBefore: () => string): CiteQuery | null {
	const match = /(?:^|\s)(-?)@(?:([^\s@[\]()#]+)(#[^\s@[\]()#]*)?)?$/.exec(lineBefore);
	if (!match) return null;
	const query = match[2] ?? '';
	const page = match[3] ?? '';
	const at = lineBefore.length - page.length - query.length - 1 - match[1]!.length;
	const line = lineBefore.slice(0, at);
	if (/\[\[(?:(?!\]\]).)*$/.test(line)) return null;
	const last = segments(textBefore()).pop();
	if (last === undefined || last.code) return null;
	const prose = last.text.slice(last.text.lastIndexOf('\n') + 1);
	if (prose.slice(0, prose.length - (lineBefore.length - at)).includes('`')) return null;
	return { from: at, query, page: page.slice(1), author: match[1] === '' };
}
