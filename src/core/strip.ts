// What a note loses before pandoc sees it: its properties, its comments,
// plugins' blocks, tags and block IDs. Pandoc would print each of them, and a
// comment is what you wrote for yourself.

import { outsideCode, segments } from './code';

/** The frontmatter block, unparsed, and the note after it. */
export function splitFrontmatter(note: string): { yaml: string | null; body: string } {
	// Without the byte order mark some Windows editors start a file with,
	// which would hide the properties, and send them out as text.
	const text = note.replace(/^\uFEFF/, '');
	const match = /^---\r?\n([\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/.exec(text);
	if (!match) return { yaml: null, body: text };
	return { yaml: match[1] ?? '', body: text.slice(match[0].length) };
}

const COMMENT = /%%|<!--/;

/**
 * The note without its `%%comments%%` and `<!-- HTML comments -->`.
 *
 * The one thing here that is about privacy rather than looks: a comment is what
 * you wrote for yourself, and pandoc would print it, or keep it as raw HTML in
 * a Markdown export. Obsidian hides both kinds. A comment runs across lines
 * and past code, only its own kind of marker closes it, and one left open runs
 * to the end of the note, the cautious reading of a comment nobody closed.
 */
export function stripComments(text: string): string {
	return splitComments(text).visible;
}

/** A `%%comment%%`'s words, and how far into the note without its comments it stood. */
export interface NoteComment {
	at: number;
	text: string;
}

/**
 * The note without its comments, as `stripComments` says, and its
 * `%%comments%%`. An HTML comment is never kept, here or anywhere.
 */
export function splitComments(text: string): { visible: string; comments: NoteComment[] } {
	let visible = '';
	let last = 0;
	const comments: NoteComment[] = [];
	for (const span of commentSpans(text)) {
		visible += text.slice(last, span.from);
		if (!span.html) comments.push({ at: visible.length, text: span.words });
		last = span.to;
	}
	return { visible: visible + text.slice(last), comments };
}

/** A comment, and where it stands in the note: from its opening marker to just past its closing one. */
export interface CommentSpan {
	from: number;
	to: number;
	/** Whether it is an `<!-- HTML comment -->`, rather than a `%%comment%%`. */
	html: boolean;
	/** What is between its markers. */
	words: string;
}

/**
 * Every comment in the note, in order, as `stripComments` reads them, with
 * where each stands, for a plugin that keeps every place in the note where it
 * is. A comment runs across lines and past code, only its own kind of marker
 * closes it, and one left open runs to the end of the note.
 */
export function commentSpans(text: string): CommentSpan[] {
	const spans: CommentSpan[] = [];
	// The comment we are in, or null outside one: where it starts, and where its words do.
	let open: { from: number; words: number; html: boolean } | null = null;
	let offset = 0;
	for (const segment of segments(text)) {
		const start = offset;
		offset += segment.text.length;
		// A marker in code is only characters.
		if (segment.code) continue;
		let rest = 0;
		for (;;) {
			if (open === null) {
				const found = COMMENT.exec(segment.text.slice(rest));
				if (!found) break;
				const from = start + rest + found.index;
				open = { from, words: from + found[0].length, html: found[0] !== '%%' };
				rest += found.index + found[0].length;
			} else {
				const closer = open.html ? '-->' : '%%';
				const at = segment.text.indexOf(closer, rest);
				if (at === -1) break;
				spans.push({ from: open.from, to: start + at + closer.length, html: open.html, words: text.slice(open.words, start + at) });
				open = null;
				rest = at + closer.length;
			}
		}
	}
	// One left open runs to the end of the note.
	if (open !== null) spans.push({ from: open.from, to: text.length, html: open.html, words: text.slice(open.words) });
	return spans;
}

export const PLUGIN_BLOCK = /^(?:[ \t]*>)*[ \t]*(?:`{3,}|~{3,})[ \t]*(?:dataview|dataviewjs|tasks|query|base)(?![\w-])/;

/**
 * The note without the code blocks that plugins draw: Dataview, Tasks, search
 * and Bases. Each is a view of the vault, and exported it is only its query.
 * The whole block goes, told by the language on its opening line, and nothing
 * inside it is read.
 */
export function dropPluginBlocks(text: string): string {
	return segments(text, false)
		.filter((segment) => !(segment.code && PLUGIN_BLOCK.test(segment.text)))
		.map((segment) => segment.text)
		.join('');
}

// A tag as Obsidian reads it: after a space or at the start of a line, of
// letters, digits, `_`, `-` and `/`, and not of digits alone.
const TAG_BODY = '[\\p{L}\\p{N}_/-]+';
const TAG = new RegExp(`(^|[ \\t])#(${TAG_BODY})`, 'gmu');
const TAG_LINE = new RegExp(`^[ \\t]*#${TAG_BODY}(?:[ \\t]+#${TAG_BODY})*[ \\t]*(?:\\r?\\n|$)`, 'gmu');
const isTag = (body: string) => !/^\p{N}+$/u.test(body);

/**
 * The note without its tags, which organise the vault and mean nothing to a
 * reader. A line of tags goes, line and all; a tag in a sentence stays as its
 * word, since the sentence may need it: `#project/alpha` is "project/alpha".
 * `#1`, and the `#` in `[[note#Heading]]`, `(#id)` or a URL, are no tags. The
 * lines are read whole, past backtick spans, since a line of tags has none.
 */
export function stripTags(text: string): string {
	const lines = outsideCode(text, (prose) => prose.replace(TAG_LINE, (line: string) => ([...line.matchAll(/#([^\s#]+)/g)].every((tag) => isTag(tag[1] ?? '')) ? '' : line)), false);
	// Not inside a link: `[[marsh2024 #p. 12]]` is a link to a page, and with
	// its # gone it would cite nothing.
	return outsideCode(lines, (prose) =>
		prose
			.split(/(\[\[(?:[^\]]|\](?!\]))*\]\])/)
			.map((part, i) =>
				i % 2 === 1
					? part
					: // A piece after a link starts where the link ends, which is no start
						// of a line: `[[Marsh]]#draft` has no tag in it.
						part.replace(TAG, (tag: string, before: string, body: string, at: number) => (isTag(body) && !(i > 0 && at === 0) ? before + body : tag)),
			)
			.join(''),
	);
}

const BLOCK_ID = /(?:^|[ \t]+)\^[A-Za-z0-9-]+[ \t]*(?=\r?$)/gm;

/**
 * The note without its block IDs: `^abc123` at the end of a line, or on a line
 * of its own after a table or a quote. They name a block for a link inside the
 * vault, and mean nothing to a reader. Fences only, so that the text is whole
 * lines, and an ID at the end of a line is never mistaken for the end of a
 * piece of it; a backtick span cannot end a line with an ID in it.
 */
export function stripBlockIds(text: string): string {
	return outsideCode(text, (prose) => prose.replace(BLOCK_ID, ''), false);
}
