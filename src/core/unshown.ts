// What a post shows otherwise than Obsidian does, or not at all, for a
// plugin to say so before it sends the post. It's here, though only In the
// Open asks, because it describes what the core's own steps and filters do
// to a post, and reads the note by the core's own rules.

import { linkpathOf } from './citations';
import { MATH, segments } from './code';
import { PLUGIN_BLOCK } from './strip';
import { EMBED, isImage, MARKDOWN_IMAGE } from './embeds';
import { LINK } from './links';

/** Every kind of thing a post won't show as Obsidian does, in the order they're listed. */
const UNSHOWN_KINDS = ['callout', 'highlight', 'width', 'math', 'mermaid', 'embed', 'plugin block', 'link within'] as const;

export type UnshownKind = (typeof UNSHOWN_KINDS)[number];

export interface Unshown {
	kind: UnshownKind;
	/** Each one as written, once, in the order of the note. */
	written: string[];
}

// A callout's first line, from its marker, in any number of quotes.
const CALLOUT = /^(?:[ \t]*>)+[ \t]*(\[![^\]\n]+\][+-]?.*?)[ \t]*$/gm;
const HIGHLIGHT = /==(?=\S)(?:[^=\n]|=(?!=))*?\S==/g;
const MERMAID = /^(?:[ \t]*>)*[ \t]*(?:`{3,}|~{3,})[ \t]*mermaid(?![\w-])/;
// A width at the end of an embed's label or an image's description, `|300` or `|300x200`.
const WIDTH = /\|\s*\d+(?:x\d+)?\s*$/;

/**
 * What in `text`, a note without its comments, a post shows otherwise than
 * Obsidian does, or not at all, so that a plugin can say so before it sends
 * the post. Only the kinds the note has, in the order of `UnshownKind`.
 *
 * - A callout is a quote, its title in bold: its kind and its folding are
 *   lost (`obsidian.lua`).
 * - A highlight is plain text, and an image's width is lost, in Markdown,
 *   which has neither. HTML keeps both.
 * - Math, and a Mermaid diagram, are shown as written, as code: a site draws
 *   neither.
 * - An embedded note, PDF or canvas is left out (`imageEmbeds`), unless
 *   `goesIn` says it goes in, as a note the vault can read does. A Markdown
 *   embed of a file that isn't an image, `![](Notes.md)`, is always left out
 *   (`imageLinks`), and so is a plugin's block (`dropPluginBlocks`).
 * - A link to a heading or a block in the note itself, `[[#Method]]`, is its
 *   words: a site gives its headings ids of its own.
 */
export function unshown(text: string, post: 'markdown' | 'html', goesIn?: (target: string) => boolean): Unshown[] {
	const found = new Map<UnshownKind, string[]>();
	const add = (kind: UnshownKind, written: string) => {
		const list = found.get(kind) ?? [];
		if (!list.includes(written)) list.push(written);
		found.set(kind, list);
	};
	const unquoted = (line: string) => line.replace(/^(?:[ \t]*>)*/, '').trim();

	for (const segment of segments(text, false)) {
		if (!segment.code) {
			for (const match of segment.text.matchAll(CALLOUT)) add('callout', match[1] ?? '');
			continue;
		}
		// A block by its first line inside, or its opening line when it has none.
		const [opening = '', ...lines] = segment.text.split('\n');
		const kind = MERMAID.test(opening) ? 'mermaid' : PLUGIN_BLOCK.test(opening) ? 'plugin block' : null;
		if (kind !== null) add(kind, lines.map(unquoted).find((line) => line !== '' && !/^(?:`{3,}|~{3,})$/.test(line)) ?? unquoted(opening));
	}
	for (const segment of segments(text)) {
		if (segment.code) continue;
		segment.text.split(MATH).forEach((part, at) => {
			if (at % 2 === 1) {
				add('math', part);
				return;
			}
			if (post === 'markdown') for (const match of part.matchAll(HIGHLIGHT)) add('highlight', match[0]);
			for (const [embed, target = '', label = ''] of part.matchAll(EMBED)) {
				if (!isImage(target) && !goesIn?.(target)) add('embed', embed);
				else if (post === 'markdown' && WIDTH.test(`|${label}`)) add('width', embed);
			}
			for (const [image, description = '', target = ''] of part.matchAll(MARKDOWN_IMAGE)) {
				// A file that isn't an image, `![](Notes.md)`, is left out, by
				// `obsidian.lua`'s own rule: no scheme of two letters or more, a
				// Windows drive being none, and no image's extension at its end.
				const written = target.startsWith('<') ? target.slice(1, -1) : target;
				if (!/^[a-z][a-z0-9+.-]+:/i.test(written) && !/\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/i.test(written)) add('embed', image);
				else if (post === 'markdown' && WIDTH.test(description)) add('width', image);
			}
			for (const [link, target = ''] of part.matchAll(LINK)) if (linkpathOf(target).trim() === '') add('link within', link);
		});
	}
	return UNSHOWN_KINDS.filter((kind) => found.has(kind)).map((kind) => ({ kind, written: found.get(kind) ?? [] }));
}
