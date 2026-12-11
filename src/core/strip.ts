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
	// What closes the comment we are in, or null outside one.
	let closer: string | null = null;
	let visible = '';
	let words = '';
	const comments: NoteComment[] = [];
	const finish = () => {
		if (closer === '%%') comments.push({ at: visible.length, text: words });
		closer = null;
		words = '';
	};
	for (const segment of segments(text)) {
		if (segment.code) {
			if (closer === null) visible += segment.text;
			else words += segment.text;
			continue;
		}
		let rest = segment.text;
		while (rest !== '') {
			if (closer === null) {
				const open = COMMENT.exec(rest);
				if (!open) {
					visible += rest;
					break;
				}
				visible += rest.slice(0, open.index);
				closer = open[0] === '%%' ? '%%' : '-->';
				rest = rest.slice(open.index + open[0].length);
			} else {
				const at = rest.indexOf(closer);
				if (at === -1) {
					words += rest;
					break;
				}
				words += rest.slice(0, at);
				rest = rest.slice(at + closer.length);
				finish();
			}
		}
	}
	// One left open runs to the end of the note.
	finish();
	return { visible, comments };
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
