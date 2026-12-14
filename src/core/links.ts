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

/** A Markdown link to a note, and where it stands in the text. */
export interface MarkdownLink {
	from: number;
	to: number;
	/** Its words, as written. */
	words: string;
	/** The note it links to, decoded and without `.md`, with its heading: `Literature/a#Claim`. */
	target: string;
}

/**
 * Every Markdown link to a note in the text, as `wikilinked` reads one, with
 * where each stands. A link to a `.md` file is one, and so is a path without
 * an extension, which Obsidian reads as a note too. A web address, a folder,
 * a file with another extension, such as a PDF, an anchor in the note, words
 * with an image in them, and a path that decodes to what a wikilink can't hold
 * are none. The text is read as it is given: leaving out code and math is
 * the caller's to do.
 */
export function markdownLinks(text: string): MarkdownLink[] {
	return [...text.matchAll(MARKDOWN_LINK)].flatMap((match) => {
		const words = match[1] ?? '';
		const target = noteTarget(words, match[2] ?? '');
		return target === null ? [] : [{ from: match.index, to: match.index + match[0].length, words, target }];
	});
}

/** The note a Markdown link's target names, path and heading, or null when it names none. */
function noteTarget(words: string, written: string): string | null {
	const bare = written.startsWith('<') ? written.slice(1, -1) : written;
	const hash = bare.indexOf('#');
	const rawPath = hash === -1 ? bare : bare.slice(0, hash);
	// An address with a scheme is one a reader can follow, by the filter's own
	// `reachable`, where one letter is a scheme too: a link to `C:/notes/a.md`
	// stays a link. An image is read by `obsidian.lua`'s rule instead (`SCHEME`).
	if (words.includes('![') || /^[a-z][\w+.-]*:/i.test(rawPath) || rawPath === '' || rawPath.endsWith('/')) return null;
	// A file with an extension other than .md is no note.
	const name = rawPath.slice(rawPath.lastIndexOf('/') + 1);
	if (/\.[A-Za-z0-9]+$/.test(name) && !/\.md$/i.test(name)) return null;
	let path: string;
	let fragment: string;
	try {
		path = decodeURIComponent(rawPath).replace(/\.md$/i, '');
		fragment = hash === -1 ? '' : decodeURIComponent(bare.slice(hash));
	} catch {
		return null;
	}
	return /[|[\]#^]/.test(path) || /[|[\]]/.test(fragment) ? null : path + fragment;
}

/**
 * Every Markdown link to a note in the vault, as the wikilink Obsidian takes it
 * for: `[Smith](smith-2017.md)` is `[[smith-2017\|Smith]]`. Obsidian writes a
 * link either way, as its "Use [[Wikilinks]]" setting says, and reads both
 * alike, so from here on every step has one kind of link to know. Which links
 * are to a note is `markdownLinks`'s to say, and code and math are left as
 * they are. The wikilink's pipe is always written `\|`, which pandoc, the
 * filter and the check all read as `|`, so it holds in a table row however the
 * row is written. A title is dropped.
 */
export function wikilinked(text: string): string {
	return outsideCode(text, (prose) =>
		outsideMath(prose, (part) => {
			let out = '';
			let last = 0;
			for (const { from, to, words, target } of markdownLinks(part)) {
				out += part.slice(last, from) + (words.trim() === '' ? `[[${target}]]` : `[[${target}\\|${words}]]`);
				last = to;
			}
			return out + part.slice(last);
		}),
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
