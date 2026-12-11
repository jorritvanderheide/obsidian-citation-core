// Links: a Markdown link to a note made the wikilink Obsidian reads it as,
// a link to a note with a post made a link to the post, and every wikilink
// read for what it names.

import { linkpathOf } from './citations';
import { outsideCode, outsideMath, segments } from './code';

export const LINK = /(?<!!)\[\[([^\]|]+)(?:\|((?:[^\]]|\](?!\]))*))?\]\]/g;

/**
 * A Markdown link, not an image, a bracket escaped by an odd run of
 * backslashes, or a footnote: its words, with brackets in them one level
 * deep, and its target, bare, with parentheses that pair up, or in `<…>`,
 * then perhaps a title, which a wikilink has no room for.
 */
const MARKDOWN_LINK = /(?<!!)(?<!(?<!\\)(?:\\\\)*\\)\[(?!\^)((?:[^[\]]|\[[^[\]]*\])*)\]\((<[^>\n]*>|(?:[^()\s]|\([^()\s]*\))+)(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^()\n]*\)))?\)/g;

/**
 * Every Markdown link to a note in the vault, as the wikilink Obsidian takes it
 * for: `[Smith](smith-2017.md)` is `[[smith-2017\|Smith]]`. Obsidian writes a
 * link either way, as its "Use [[Wikilinks]]" setting says, and reads both
 * alike, so from here on every step has one kind of link to know. A link to a
 * `.md` file is one, and so is a path without an extension, which Obsidian
 * reads as a note too: `[Smith](smith-2017)`. A web address, a folder, a file
 * with another extension, such as a PDF, and an anchor in the note are left as
 * they are, and so are code and math, words with an image in them, and a path
 * that decodes to what a wikilink can't hold. The wikilink's pipe is always
 * written `\|`, which pandoc, the filter and the check all read as `|`, so it
 * holds in a table row however the row is written. A title is dropped.
 */
export function wikilinked(text: string): string {
	return outsideCode(text, (prose) =>
		outsideMath(prose, (part) =>
			part.replace(MARKDOWN_LINK, (link: string, words: string, written: string) => {
				const bare = written.startsWith('<') ? written.slice(1, -1) : written;
				const hash = bare.indexOf('#');
				const rawPath = hash === -1 ? bare : bare.slice(0, hash);
				if (words.includes('![') || /^[a-z][\w+.-]*:/i.test(rawPath) || rawPath === '' || rawPath.endsWith('/')) return link;
				// A file with an extension other than .md is no note.
				const name = rawPath.slice(rawPath.lastIndexOf('/') + 1);
				if (/\.[A-Za-z0-9]+$/.test(name) && !/\.md$/i.test(name)) return link;
				let path: string;
				let fragment: string;
				try {
					path = decodeURIComponent(rawPath).replace(/\.md$/i, '');
					fragment = hash === -1 ? '' : decodeURIComponent(bare.slice(hash));
				} catch {
					return link;
				}
				if (/[|[\]#^]/.test(path) || /[|[\]]/.test(fragment)) return link;
				return words.trim() === '' ? `[[${path}${fragment}]]` : `[[${path}${fragment}\\|${words}]]`;
			}),
		),
	);
}

/**
 * Every link to a note that is a post on a website, as a link to that post: a
 * post In the Open sends links to the posts it links to. Run on what `prepare`
 * made, before pandoc, and here because it reads links as the core does. `urlFor` gives a
 * note's post's address, or null for a note that isn't one, whose link is left
 * as written, so the filter makes it its words. The link's words are its alias,
 * or the note's name, as Obsidian shows it; a heading in it is the note's, so
 * the link goes to the post.
 */
export function linkPosts(text: string, urlFor: (linkpath: string) => string | null): string {
	return outsideCode(text, (prose) =>
		prose.replace(LINK, (link: string, target: string, alias?: string) => {
			const linkpath = linkpathOf(target).trim();
			if (linkpath === '') return link;
			const url = urlFor(linkpath);
			if (url === null) return link;
			const name = linkpath.slice(linkpath.lastIndexOf('/') + 1).replace(/\.md$/, '');
			const words = (alias ?? name).trim() || name;
			return `[${words.replace(/[[\]\\]/g, '\\$&')}](<${url}>)`;
		}),
	);
}

/**
 * Every wikilink outside code: its target as written, and the words it shows,
 * as the filter writes a link it doesn't keep. Those are the alias, or without
 * one the target up to its heading, or the heading of a link within the note.
 * Embeds are not links.
 */
export function wikilinks(text: string): { target: string; words: string }[] {
	return segments(text)
		.filter((segment) => !segment.code)
		.flatMap((segment) =>
			[...segment.text.matchAll(LINK)].map((match) => {
				const target = (match[1] ?? '').trim();
				const [name = '', ref = ''] = target.split(/#(.*)/);
				return { target, words: match[2]?.trim() || name.trim() || ref.replace(/^\^/, '') };
			}),
		);
}
