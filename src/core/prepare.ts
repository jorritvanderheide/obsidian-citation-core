// A note, made into what pandoc is given: every step, in its order.
import { linkpathOf, propertyKey, type LinkKind } from './citations';
import { documentMetadata, postMetadata, type Post } from './document';
import { embedNotes, imageEmbeds, imageLinks } from './embeds';
import { linkPosts, wikilinked, wikilinks } from './links';
import { dropPluginBlocks, splitFrontmatter, stripBlockIds, stripComments, stripTags } from './strip';
import { footnotes, liftHeadings } from './structure';
import { unshown, type Unshown } from './unshown';

/** What a link resolves to, from the note being exported. */
export interface Linked {
	/** Its path in the vault. */
	path: string;
	/** Its path on disk. */
	file: string;
	/** Its frontmatter, when it is a note that has one. */
	frontmatter: unknown;
}

/** What the vault answers, for the note being exported. */
export interface Vault {
	/**
	 * The note or file a linkpath resolves to, or null: from the note being
	 * read, or from the note at `from`, the path of an embedded one.
	 */
	resolve(linkpath: string, from?: string): Linked | null;
	/** A frontmatter block, parsed. */
	parseYaml(yaml: string): unknown;
	/**
	 * The text of a note, by its path in the vault, or null when it can't be
	 * read. Given, an embedded note goes in with the note (`embedNotes`);
	 * without it, an embedded note is left out.
	 */
	read?(path: string): string | null;
}

export interface Options {
	/** The note's file name, the title of last resort. */
	name: string;
	/** The frontmatter property holding a paper note's citation key. */
	keyProperty: string;
	/** Whether the citation style puts citations in footnotes, from `noteStyle`. */
	noteStyle: boolean;
	/** A post for a website, as Markdown or HTML, rather than a document: its metadata is a post's (`postMetadata`). */
	post?: Post;
	/**
	 * For a post, the address of a linked note's own post, or null for a note
	 * that isn't one: a link to a note with a post goes to the post
	 * (`linkPosts`), and one without is listed in `unpublished`.
	 */
	postOf?: (linkpath: string) => string | null;
	/** A note read as slides, from `slidesOf`: its first heading stays on its slide, and every heading stays at its level. */
	slides?: boolean;
}

export interface Prepared {
	/** The note as pandoc's markdown, for pandoc to read (`Pandoc.run`). */
	markdown: string;
	/** The document's metadata, for a file of its own. */
	metadata: Record<string, unknown>;
	/**
	 * Each linked note's citation key, by the linkpath its links use, for the
	 * filter, which cites the key (`withFiles` writes it out).
	 */
	citationKeys: Record<string, string>;
	/**
	 * What a linkpath is in the vault: a paper note, with a key property, any
	 * other note or file, or nothing. `lostCitations` sorts the filter's report
	 * by it, for every link the filter reports.
	 */
	linkOf: (linkpath: string) => LinkKind;
	/**
	 * For a post, links to notes of your own that have no post, which go out
	 * as their words: the words the post shows, and the note the link is to,
	 * each pair once. Always empty for a document.
	 */
	unpublished: { words: string; note: string }[];
	/**
	 * For a post, what in the note it won't show as Obsidian does (`unshown`).
	 * Always empty for a document.
	 */
	unshown: Unshown[];
}

/**
 * Whether a note is an Excalidraw drawing, which Obsidian draws as a picture:
 * its file is Markdown, with the drawing's data and a note to switch views in
 * it, which no reader of the export should get. Left out, as other embeds
 * that aren't notes are.
 */
function drawing(linked: Linked): boolean {
	const frontmatter = linked.frontmatter;
	return linked.path.toLowerCase().endsWith('.excalidraw.md') || (frontmatter !== null && typeof frontmatter === 'object' && 'excalidraw-plugin' in frontmatter);
}

/**
 * The note, made into pandoc's input.
 *
 * First what never leaves: comments. Then, when the vault can read a note,
 * embedded notes go in, without their own comments, so that every step after
 * reads them as part of the note. Then block IDs, plugins' code blocks and
 * tags, which mean nothing outside the vault, with Markdown links to the vault
 * made the wikilinks Obsidian reads them as. The links are read then, for what
 * each one is in the vault. Then footnotes are written the way pandoc reads
 * them, the title is lifted, and images are resolved on what is left.
 *
 * A link is a paper when the note it resolves to has a key property, whatever
 * the note is called; the filter cites that key (`citationKeys`). A link
 * within the note, `[[#Heading]]`, is never one, though Obsidian resolves it
 * to the note itself.
 *
 * For a post, what it won't show as Obsidian does is listed too
 * (`unshown`), from the note as written, without its comments.
 */
export function prepare(text: string, vault: Vault, options: Options): Prepared {
	const resolve = (linkpath: string) => (linkpath === '' ? null : vault.resolve(linkpath));
	const propertyOf = (linkpath: string) => propertyKey(resolve(linkpath)?.frontmatter, options.keyProperty);

	const { yaml, body } = splitFrontmatter(text);
	const visible = stripComments(body);
	const embedded = (linkpath: string) => {
		const linked = resolve(linkpath);
		if (linked === null || !linked.path.endsWith('.md') || drawing(linked)) return null;
		const text = vault.read?.(linked.path) ?? null;
		return text === null ? null : { path: linked.path, text };
	};
	// A link in an embedded note leads where it leads from that note.
	const relink = (linkpath: string, from: string) => {
		if (linkpath === '') return null;
		const there = vault.resolve(linkpath, from);
		if (there === null || resolve(linkpath)?.path === there.path) return null;
		return there.path.replace(/\.md$/i, '');
	};
	const whole = vault.read ? embedNotes(visible, embedded, relink) : visible;
	const prose = stripTags(dropPluginBlocks(stripBlockIds(wikilinked(whole))));
	const targets = wikilinks(prose).map(({ words, target }) => ({ words, linkpath: linkpathOf(target).trim() }));
	const linkOf = (linkpath: string): LinkKind => {
		if (resolve(linkpath) === null) return null;
		const key = propertyOf(linkpath);
		return key === null ? { kind: 'note' } : { kind: 'paper', key };
	};
	const citationKeys: Record<string, string> = {};
	const cite = (linkpath: string) => {
		const link = linkOf(linkpath);
		if (link?.kind === 'paper') citationKeys[linkpath] = link.key;
	};
	for (const { linkpath } of targets) cite(linkpath);

	const footnoted = footnotes(prose);
	const posted = options.postOf ? linkPosts(footnoted, options.postOf) : footnoted;
	const { title, body: lifted } = options.slides ? { title: null, body: posted } : liftHeadings(posted);
	// Forward slashes, which pandoc reads on every platform.
	const file = (linkpath: string) => vault.resolve(linkpath)?.file.replace(/\\/g, '/') ?? null;
	const markdown = imageEmbeds(imageLinks(lifted, file), file);
	const frontmatter = yaml === null ? null : vault.parseYaml(yaml);
	const metadata = options.post
		? postMetadata(frontmatter, title, options.name, options.noteStyle, options.post)
		: documentMetadata(frontmatter, title, options.name, options.noteStyle);
	// Pandoc reads the metadata as Markdown too, and the filter cites a link
	// there, in an abstract that builds on a paper.
	for (const words of textIn(metadata)) {
		for (const { target } of wikilinks(wikilinked(words))) cite(linkpathOf(target).trim());
	}
	return {
		markdown,
		metadata,
		citationKeys,
		linkOf,
		unpublished: options.postOf ? unpublished(targets, resolve, propertyOf, options.postOf) : [],
		unshown: options.post ? unshown(visible, options.post, vault.read ? (target) => embedded(linkpathOf(target).trim()) !== null : undefined) : [],
	};
}

/** Every string in the metadata, in lists and maps too. */
function textIn(value: unknown): string[] {
	if (typeof value === 'string') return [value];
	if (Array.isArray(value)) return value.flatMap(textIn);
	if (value !== null && typeof value === 'object') return Object.values(value).flatMap(textIn);
	return [];
}

/**
 * The links of a post to notes of your own without a post: not a paper, which
 * is a citation, and not a file, such as a PDF, which is no note. Each one by
 * the words the post shows and the note it links to, once, in the order of the
 * note.
 */
function unpublished(
	targets: { words: string; linkpath: string }[],
	resolve: (linkpath: string) => Linked | null,
	keyOf: (linkpath: string) => string | null,
	postOf: (linkpath: string) => string | null,
): { words: string; note: string }[] {
	const found: { words: string; note: string }[] = [];
	for (const { words, linkpath } of targets) {
		const linked = resolve(linkpath);
		if (linked === null || !linked.path.endsWith('.md') || keyOf(linkpath) !== null || postOf(linkpath) !== null) continue;
		if (!found.some((link) => link.words === words && link.note === linkpath)) found.push({ words, note: linkpath });
	}
	return found;
}
