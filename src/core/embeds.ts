// Embeds and images: an embedded note put in as the text Obsidian shows
// there, and an image as the file Obsidian would show, by the path pandoc
// needs. What isn't an image stays out.

import { linkpathOf } from './citations';
import { lineKinds, outsideCode, segments } from './code';
import { splitFrontmatter, stripComments } from './strip';
import { FOOTNOTE, LEADING_H1 } from './structure';
import { wikilinked } from './links';

export const IMAGE = /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/i;
/** `![[target#subpath|label]]`: the target, the `#Heading` or `#^block` after it, and the label. */
export const EMBED = /!\[\[([^\]|#^]+)([#^][^\]|]*)?(?:\|([^\]]*))?\]\]/g;
const EMBED_LINE = new RegExp(`^[ \\t]*${EMBED.source}[ \\t]*(?:\\r?\\n|$)`, 'gm');

export const isImage = (target: string) => IMAGE.test(linkpathOf(target.trim()));

/**
 * Every `![[image.png]]` as a markdown image of the file Obsidian would show,
 * and every other embed gone.
 *
 * Which file that is, is Obsidian's to say, so `resolve` asks it: a bare name
 * can live in any folder. An image it cannot resolve is left as written, so
 * pandoc's warning names it. `|300` is a width, as in Obsidian, alone or after
 * a description, `|A chart|300`; any other text after `|` is the description.
 *
 * An embedded note is for whoever wrote it, like the note linked, and so is a
 * PDF or a canvas: all of them are dropped, and one on a line of its own takes
 * its line with it. That pass reads whole lines, past backtick spans, since a
 * line with only an embed on it has none.
 */
export function imageEmbeds(text: string, resolve: (linkpath: string) => string | null): string {
	const lines = outsideCode(text, (prose) => prose.replace(EMBED_LINE, (line: string, target: string) => (isImage(target) ? line : '')), false);
	return outsideCode(lines, (prose) =>
		prose.replace(EMBED, (embed: string, target: string, _subpath?: string, label?: string) => {
			if (!isImage(target)) return '';
			const linkpath = linkpathOf(target.trim());
			const path = resolve(linkpath);
			if (path === null) return embed;

			const sized = /^(?:(.*?)\\?\|)?\s*(\d+)(?:x\d+)?\s*$/.exec(label ?? '');
			const width = sized?.[2];
			const alt = (sized ? (sized[1] ?? '') : (label ?? '')).trim();
			return `![${alt}](<${path}>)${width ? `{width=${width}px}` : ''}`;
		}),
	);
}

/** A note an embed resolves to: its path in the vault, and its text. */
export interface EmbeddedNote {
	path: string;
	text: string;
}

// What a line opens with that an embed's text has to go on under: quotes, then
// indentation and a list marker.
const CONTAINERS = /^((?:[ \t]*>)*)([ \t]*(?:(?:[*+-]|\d{1,9}[.)])[ \t]+)?)/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*\r?\n?$/;
const LIST_ITEM = /^([ \t]*)(?:[*+-]|\d{1,9}[.)])[ \t]/;

/** A heading as a link names it: Obsidian writes the characters a link can't hold as spaces. */
const headingKey = (heading: string) =>
	heading
		.replace(/[#|^:%[\]\\]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.toLowerCase();

/**
 * The part of a note an embed's `#Heading` or `#^block` names, or null when
 * the note has no such part. A heading takes its section with it, down to the
 * next heading as high; `#A#B` is the heading B under A, found by B. A block
 * is the paragraph its ID ends, the list item with what is nested in it, or,
 * for an ID on a line of its own, the block right above.
 */
function partOf(text: string, subpath: string): string | null {
	const lines = text.split(/(?<=\n)/);
	const kinds = lineKinds(lines);
	const prose = (i: number) => kinds[i]?.kind !== 'fence' && kinds[i]?.kind !== 'in fence';
	const blank = (line: string) => line.trim() === '';

	const block = /^#?\^([A-Za-z0-9-]+)$/.exec(subpath);
	if (!block) {
		const wanted = headingKey(subpath.split('#').filter((part) => part.trim() !== '').at(-1) ?? '');
		const start = lines.findIndex((line, i) => prose(i) && headingKey(HEADING.exec(line)?.[2] ?? '\0') === wanted);
		if (start === -1) return null;
		const level = HEADING.exec(lines[start]!)![1]!.length;
		let end = start + 1;
		while (end < lines.length && !(prose(end) && (HEADING.exec(lines[end]!)?.[1]?.length ?? 7) <= level)) end++;
		return lines.slice(start, end).join('');
	}

	const id = block[1]!;
	const ends = new RegExp(`(?:^|[ \\t])\\^${id}[ \\t]*\\r?\\n?$`);
	const at = lines.findIndex((line, i) => prose(i) && ends.test(line));
	if (at === -1) return null;
	const line = lines[at]!;
	if (line.trim() === `^${id}`) {
		// Obsidian writes a blank line between a table or a quote and its ID.
		let to = at;
		while (to > 0 && blank(lines[to - 1]!)) to--;
		let from = to;
		if (to > 0 && !prose(to - 1)) {
			// A code block, which can have a blank line inside: all of it, from its
			// opening fence, or half of it would go in and turn the rest into code.
			while (from > 0 && kinds[from - 1]?.kind === 'in fence') from--;
			if (from > 0 && kinds[from - 1]?.kind === 'fence') from--;
		} else {
			while (from > 0 && !blank(lines[from - 1]!) && prose(from - 1)) from--;
		}
		return lines.slice(from, to).join('');
	}
	const item = LIST_ITEM.exec(line);
	if (item) {
		const indent = item[1]!.length;
		let to = at + 1;
		while (to < lines.length && !blank(lines[to]!) && /^[ \t]*/.exec(lines[to]!)![0].length > indent) to++;
		return lines
			.slice(at, to)
			.map((nested) => nested.slice(indent))
			.join('');
	}
	if (HEADING.test(line)) return line;
	let from = at;
	// Not into a code block right above, which ends the paragraph as a heading
	// does: half of it would go in, and turn the rest of the note into code.
	while (from > 0 && !blank(lines[from - 1]!) && !HEADING.test(lines[from - 1]!) && prose(from - 1)) from--;
	return lines.slice(from, at + 1).join('');
}

/**
 * Every `![[note]]`, `![[note#Heading]]` and `![[note#^block]]` as the text
 * Obsidian shows there, from the note `note` resolves it to.
 *
 * The embedded text loses its properties and comments first, the way the
 * note does, so a comment left open in it ends with it. A whole note loses
 * its leading H1 too, which is its title, as the note's own is lifted into the
 * document's: a chapter embedded in a thesis starts under the thesis's own
 * heading for it. A `#Heading` keeps its heading. Its embeds are read
 * too, except one of a note it is already inside, which would never end. Its
 * footnotes get labels of their own, so its `[^1]` and the note's are two
 * footnotes. On a line of its own, the text goes in as the blocks it is, under
 * the quote or list item the embed is in; in a sentence, it splits the
 * paragraph around it, as Obsidian draws it.
 *
 * What isn't transcluded is left as written, for `imageEmbeds`: an image, a
 * note that can't be read, a heading or block that isn't there, and an embed
 * in a table row, which can't hold blocks.
 */
export function embedNotes(text: string, note: (linkpath: string) => EmbeddedNote | null, relink?: (linkpath: string, from: string) => string | null): string {
	let count = 0;
	const embed = (text: string, inside: string[]): string => {
		let lineStart = true;
		return segments(text)
			.map((segment) => {
				const startsLine = lineStart;
				lineStart = segment.text.endsWith('\n');
				if (segment.code) return segment.text;
				return segment.text.replace(EMBED, (match: string, target: string, subpath: string | undefined, _label: string | undefined, offset: number, prose: string) => {
					if (isImage(target)) return match;
					const lineFrom = prose.lastIndexOf('\n', offset - 1) + 1;
					const before = lineFrom > 0 || startsLine ? prose.slice(lineFrom, offset) : null;
					if (before !== null && /^(?:[ \t]*>)*[ \t]*\|/.test(before)) return match;
					const found = note(linkpathOf(target.trim()));
					if (found === null || inside.includes(found.path)) return match;
					const body = stripComments(splitFrontmatter(found.text).body);
					const part = subpath ? partOf(body, subpath.replace(/\\$/, '')) : body.replace(LEADING_H1, '');
					if (part === null) return match;

					const n = ++count;
					const moved = relink ? relinked(part, found.path, relink) : part;
					const labelled = outsideCode(moved, (words) => words.replace(FOOTNOTE, (_: string, label: string) => `[^${label}-embed${n}]`));
					const lines = embed(labelled, [...inside, found.path])
						.replace(/^(?:[ \t]*\r?\n)+/, '')
						.trimEnd()
						.split(/\r?\n/);
					const containers = before === null ? null : CONTAINERS.exec(before);
					const under = containers ? containers[1]! + containers[2]!.replace(/\S/g, ' ') : '';
					const gap = under.trimEnd();
					const words = lines.map((line, i) => (i === 0 ? line : line === '' ? gap : under + line)).join('\n');
					if (words === '') return '';

					const lineTo = prose.indexOf('\n', offset + match.length);
					const after = prose.slice(offset + match.length, lineTo === -1 ? undefined : lineTo);
					if (containers && containers[0].length === before!.length && after.trim() === '') {
						// A list item goes on from its marker: a blank line there would end it.
						const listed = /\S/.test(containers[2]!);
						return `${listed ? '' : `\n${under}`}${words}\n${gap}`;
					}
					return `\n${gap}\n${under}${words}\n${gap}\n${under}`;
				});
			})
			.join('');
	};
	return embed(text, []);
}

/**
 * An embedded note's text, from the note at `from`, with each link and image
 * that leads somewhere else from the note it goes into written so it leads
 * where Obsidian takes it from `from`: `relink` says how, or null when it
 * leads the same way. A link Obsidian writes as a relative path,
 * `[[../../Literature/Marsh]]`, would lead nowhere, and a citation would be
 * lost. The words a link shows stay; a link without words shows its new path.
 */
function relinked(text: string, from: string, relink: (linkpath: string, from: string) => string | null): string {
	return outsideCode(wikilinked(text), (prose) =>
		prose
			.replace(/(!?\[\[)([^\]|#^]+)/g, (link: string, open: string, target: string) => {
				// In a table row, the pipe after it is written `\|`.
				const escaped = target.endsWith('\\');
				const to = relink((escaped ? target.slice(0, -1) : target).trim(), from);
				return to === null ? link : `${open}${to}${escaped ? '\\' : ''}`;
			})
			.replace(MARKDOWN_IMAGE, (image: string, description: string, target: string, title?: string) => {
				const linkpath = imageTarget(target);
				if (linkpath === null) return image;
				const to = relink(linkpath, from);
				return to === null ? image : `![${description}](<${to}>${title ?? ''})`;
			}),
	);
}

/** `![description](path "title")`, with the path in `<…>` or not. */
export const MARKDOWN_IMAGE = /!\[((?:[^\]\\]|\\.)*)\]\(\s*(<[^>\n]*>|[^\s)]+)(\s+"[^"\n]*")?\s*\)/g;
/**
 * An address with a scheme, `https:` or `data:`, which is no file in the vault.
 * A scheme has two letters or more, so a Windows drive, `C:`, is none, by
 * `obsidian.lua`'s own rule.
 */
export const SCHEME = /^[a-z][a-z0-9+.-]+:/i;

/**
 * The file a markdown image's target names, with its `%20`s decoded, or null
 * when it names none: empty, an address with a scheme, or `#` within the note.
 */
function imageTarget(target: string): string | null {
	const written = target.startsWith('<') ? target.slice(1, -1) : target;
	if (written === '' || SCHEME.test(written) || written.startsWith('#')) return null;
	try {
		return decodeURI(written);
	} catch {
		// A lone % is part of the name.
		return written;
	}
}

/**
 * Every markdown image of a file in the vault, `![A bed](bed.png)`, as the
 * file Obsidian would show, the way `imageEmbeds` writes an embed.
 *
 * Obsidian finds the file as it finds a link, so `resolve` is asked, with the
 * path's `%20`s decoded: a bare name can live in any folder, which pandoc
 * wouldn't find. `|300` at the end of the description is a width, as in
 * Obsidian. An address on the web, an image Obsidian can't find, and code are
 * left as written. A file in the vault that isn't an image, `![](Notes.md)` or
 * `![](paper.pdf)`, which Obsidian writes for an embed with wikilinks off, is
 * left out, as `imageEmbeds` leaves out such an embed: pandoc would pack the
 * whole file into a Word export, comments and properties too.
 */
export function imageLinks(text: string, resolve: (linkpath: string) => string | null): string {
	return outsideCode(text, (prose) =>
		prose.replace(MARKDOWN_IMAGE, (image: string, description: string, target: string, title?: string) => {
			const linkpath = imageTarget(target);
			if (linkpath === null) return image;
			const path = resolve(linkpath);
			if (!IMAGE.test(linkpath)) return path === null ? image : '';
			if (path === null) return image;
			const sized = /^(.*?)\\?\|\s*(\d+)(?:x\d+)?\s*$/.exec(description);
			const alt = sized ? (sized[1] ?? '').trim() : description;
			return `![${alt}](<${path}>${title ?? ''})${sized ? `{width=${sized[2]}px}` : ''}`;
		}),
	);
}
