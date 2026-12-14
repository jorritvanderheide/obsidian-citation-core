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

/** A link's target without its heading, `a` for `[[a#Methods]]`. */
const noteOf = (link: LinkSpan) => link.target.replace(/#.*$/, '').trim();

/**
 * The name a link cites by: its target without a folder, a heading or `.md`,
 * as `citationLink` names it. The filter finds the key in a label only as a
 * word of its own, so `-a.md` would leave the author in.
 */
export function linkName(link: LinkSpan): string {
	const target = noteOf(link);
	return (target.split('/').pop() ?? target).replace(/\.md$/i, '');
}

/**
 * A label with the name written as `name.md`, as Toggle author wrote it for a
 * link typed with `.md` before 0.13.0, with the name as the filter reads it:
 * `-marsh2024.md` becomes `-marsh2024`, so it toggles back and keeps its words.
 */
function withoutMd(label: string, name: string): string {
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const written = new RegExp(`(^|[ \\t\\n\\v\\f\\r])(-?@?)${escaped}\\.[mM][dD](?=$|[ \\t\\n\\v\\f\\r,;])`, 'g');
	return label.replace(written, (_: string, space: string, marks: string) => `${space}${marks}${name}`);
}

/** A space as the filter's Lua reads one, `%s`: not a no-break space, which JavaScript's `\s` takes. */
const SPACE = /[ \t\n\v\f\r]/;

/**
 * Where a label repeats the name as a word, the way the filter's `spelled`
 * finds it: the index just past it, or -1. An `@` against the name, pandoc's
 * habit, and a `-` before that, which leaves the author out, still count as
 * the name standing alone.
 */
function pastName(label: string, name: string): number {
	for (let at = label.indexOf(name); at !== -1; at = label.indexOf(name, at + 1)) {
		const end = at + name.length;
		let start = at;
		if (label[start - 1] === '@') start--;
		if (label[start - 1] === '-') start--;
		const before = start === 0 || SPACE.test(label[start - 1] ?? '');
		const after = end === label.length || SPACE.test(label[end] ?? '') || label[end] === ',' || label[end] === ';';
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
	const target = noteOf(link);
	const name = linkName(link);
	const label = withoutMd(link.label ?? name, name);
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
	const target = noteOf(link);
	const name = linkName(link);
	const heading = /#(.*)$/.exec(link.target)?.[1]?.trim() ?? '';
	let label = withoutMd(link.label ?? (isLocator(heading) ? `${name}, ${heading}` : name), name);

	const end = pastName(label, name);
	if (end === -1) {
		const comma = label.indexOf(',');
		const page = comma !== -1 && isLocator(label.slice(comma + 1)) ? label.slice(comma) : '';
		label = `-${name}${page}`;
	} else {
		// The `-` goes before an `@`, as in `-@a`, which is where the filter reads it.
		let mark = end - name.length;
		if (label[mark - 1] === '@') mark--;
		label = label[mark - 1] === '-' ? label.slice(0, mark - 1) + label.slice(mark) : `${label.slice(0, mark)}-${label.slice(mark)}`;
	}
	return label === name ? `[[${target}]]` : `[[${target}|${label}]]`;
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
