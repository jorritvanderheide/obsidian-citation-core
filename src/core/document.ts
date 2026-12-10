// What pandoc is asked to make: the document's metadata and the command line.

import { propertiesOf, textOf } from './citations';

/**
 * The frontmatter keys pandoc makes something of, and the only ones passed on.
 *
 * Not the whole frontmatter: the Word writer keeps every key it does not know
 * as a custom document property, so tags, reading states and whatever else
 * organises the vault would travel inside the file you send a supervisor.
 */
const DOCUMENT_KEYS = ['subtitle', 'author', 'date', 'abstract', 'keywords', 'lang', 'reference-section-title'];

/**
 * The document's metadata, from the note.
 *
 * The title is the note's leading H1 when it has one, because that is the title
 * the note shows; then a `title` property; then the file name, which is what
 * Obsidian shows when there is neither. A reference list is headed References,
 * or Bibliography under a style that cites in footnotes, as Chicago's notes
 * and MHRA call it, unless the note says otherwise, for a note in another
 * language.
 */
export function documentMetadata(frontmatter: unknown, heading: string | null, name: string, noteStyle: boolean): Record<string, unknown> {
	const properties = propertiesOf(frontmatter);
	const property = typeof properties.title === 'string' ? properties.title.trim() : '';

	const metadata: Record<string, unknown> = {
		title: heading ?? (property || name),
		'reference-section-title': noteStyle ? 'Bibliography' : 'References',
	};
	for (const key of DOCUMENT_KEYS) {
		if (properties[key] !== undefined && properties[key] !== null) metadata[key] = properties[key];
	}
	return metadata;
}

/**
 * Whether a `.csl` style puts its citations in footnotes: its `class` is
 * `note` rather than `in-text`. `pandoc/after-citeproc.lua` reads a style the
 * same way.
 */
export function noteStyle(csl: string): boolean {
	return /<style\b[^>]*\sclass\s*=\s*["']note["']/.test(csl);
}

/**
 * What pandoc's error output means, in plain words, for the failures a PDF
 * usually meets: a LaTeX package the TeX distribution doesn't have, as with
 * BasicTeX or a small MiKTeX, a font a `mainfont` of yours names that isn't
 * installed, and a `--pdf-engine` that isn't. Null for anything else.
 */
export function explainPandocError(stderr: string): string | null {
	const pkg = /LaTeX Error: File `([^']+)\.sty' not found/.exec(stderr)?.[1];
	if (pkg !== undefined) {
		return `Your TeX distribution doesn't have the LaTeX package ${pkg}, which the PDF needs. Install it with your TeX distribution's package manager (with TeX Live: tlmgr install ${pkg}), or install the full TeX Live.`;
	}
	const font = /fontspec Error:[\s\S]*?The font "([^"]+)" cannot be found/.exec(stderr)?.[1];
	if (font !== undefined) {
		return `The PDF asks for the font ${font}, and xelatex can't find it on your computer. Install the font, or change the font in your Pandoc arguments.`;
	}
	// Quoted by pandoc 3.13, and bare by 3.7.
	const missing = /^(?:'([^']+)'|(\S+)) not found\. Please select a different --pdf-engine/m.exec(stderr);
	const engine = missing?.[1] ?? missing?.[2];
	if (engine !== undefined) {
		return `The PDF needs ${engine}, and pandoc can't find it. Install it, or change the --pdf-engine in your Pandoc arguments.`;
	}
	return null;
}

/**
 * The message for a pandoc that stopped with `stderr`: what it means first,
 * when `explainPandocError` knows, and pandoc's own words after it, the first
 * lines only, since a LaTeX log goes on for pages.
 */
export function pandocFailure(stderr: string): string {
	const said = stderr.trim();
	const explained = explainPandocError(said);
	if (explained === null) return said;
	const lines = said.split('\n');
	return `${explained}\n\nPandoc said: ${lines.slice(0, 6).join('\n')}${lines.length > 6 ? '\n…' : ''}`;
}

/**
 * A `.csl` style's title, as Zotero lists it under Settings > Cite: the
 * first `<title>` in its `<info>`, with XML's escapes undone. Null for a
 * file without one.
 */
export function styleTitle(csl: string): string | null {
	const info = /<info\b[^>]*>([\s\S]*?)<\/info>/.exec(csl)?.[1] ?? '';
	const title = /<title\b[^>]*>([\s\S]*?)<\/title>/.exec(info)?.[1]?.trim();
	if (!title) return null;
	return title
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
		.replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
		.replace(/&amp;/g, '&');
}

/**
 * Markdown has no title block of its own, so the title goes on top as a
 * heading. Only the title: the rest of the metadata, and the bibliography's
 * path on your disk with it, stays out of text meant for pasting elsewhere.
 */
export const MARKDOWN_TEMPLATE = '$if(title)$# $title$\n\n$endif$$body$\n';

/**
 * Whether one newline in the note is a line break, as Obsidian shows it: unless
 * its strict line breaks are on, which they are not by default, and pandoc
 * would join the lines. `app` is the vault's `app.json`, which holds the
 * setting, since the plugin API does not.
 */
export function lineBreaks(app: unknown): boolean {
	return !(app !== null && typeof app === 'object' && (app as Record<string, unknown>).strictLineBreaks === true);
}

/** What every run reads a note with: the files and settings `readingArgs` builds pandoc's reading from. */
export interface Reading {
	/** The filter for Obsidian's syntax that is not about citations, on disk. */
	obsidian: string;
	/** The citation filter, on disk. */
	filter: string;
	/** The document's metadata, as JSON on disk, with the key map in it (`withCitationKeys`). */
	metadata: string;
	/** The bibliography, on disk, or null to run without citations. */
	bibliography: string | null;
	/** Where pandoc looks for images: folders joined with Node's `path.delimiter`. */
	resourcePath: string;
	/** Whether one newline is a line break, from `lineBreaks`. */
	hardLineBreaks: boolean;
}

/**
 * How every run reads the note, an export's and a post's, so a note reads the
 * same on a site as in a Word file. The note itself goes in on its own
 * (`Pandoc.run`, on stdin), and its
 * metadata in a file of its own: pandoc reads a block between `---` lines as
 * metadata wherever it is, and in the note that is text Obsidian shows, whose
 * keys would travel inside a Word file. The two table syntaxes Obsidian does
 * not have go too, since they read the same block as a table, and so do the
 * blank lines pandoc wants before a list, a quote and a heading, which
 * Obsidian does not: a callout inside a callout is a quote right after a line.
 * And an image alone in its paragraph stays an image: pandoc would make it a
 * figure with its alt text as the caption, which Obsidian never shows. A
 * caption is an italic line under the image (`obsidian.lua`).
 * Raw TeX is off too: Obsidian shows `\slash` and `C:\path` as written, and
 * pandoc took them for LaTeX commands and dropped them. A LaTeX command goes
 * in as a raw inline, `` `\newpage`{=latex} ``.
 */
export function readingArgs(run: Reading): string[] {
	const breaks = run.hardLineBreaks ? '+hard_line_breaks' : '';
	const args = [
		`--from=markdown+wikilinks_title_after_pipe+mark+lists_without_preceding_blankline${breaks}-yaml_metadata_block-simple_tables-multiline_tables-blank_before_blockquote-blank_before_header-implicit_figures-raw_tex`,
		`--metadata-file=${run.metadata}`,
		`--lua-filter=${run.obsidian}`,
		`--lua-filter=${run.filter}`,
	];
	if (run.bibliography) args.push(`--bibliography=${run.bibliography}`);
	args.push(`--resource-path=${run.resourcePath}`);
	return args;
}

/**
 * The document's metadata with what the filter needs to know, as JSON written
 * as hexadecimal, since pandoc reads metadata as Markdown, and a run of
 * hexadecimal digits is one word it leaves alone. The filter takes both out
 * again, so they never reach a file.
 *
 * - `citationKeys`: each linked note's citation key, from `prepare`.
 * - `bibliographyKeys`: every key in the bibliographies pandoc is given, read
 *   by the plugin with `bibEntries`. Given, the filter opens no file. Lua
 *   opens a file by its bytes, which on Windows can miss one under a user
 *   folder like Jörg's, and it doesn't read `~`. Left out, as for a run of
 *   the filter by hand, it reads the bibliographies itself.
 */
export function withCitationKeys(metadata: Record<string, unknown>, citationKeys: Record<string, string>, bibliographyKeys?: string[]): Record<string, unknown> {
	const hex = (value: unknown) => Array.from(new TextEncoder().encode(JSON.stringify(value)), (byte) => byte.toString(16).padStart(2, '0')).join('');
	return {
		...metadata,
		...(Object.keys(citationKeys).length > 0 ? { 'citation-keys': hex(citationKeys) } : {}),
		...(bibliographyKeys ? { 'bibliography-keys': hex(bibliographyKeys) } : {}),
	};
}

/**
 * Pandoc's arguments for the check before a run: the note read as the run
 * will read it, your arguments, so a `--bibliography` of yours counts, and a
 * request for the filter's report of the links it turned into words, which
 * comes back in the metadata of pandoc's JSON, written to `output`
 * (`reportIn`). No citeproc.
 */
export function checkArgs(run: Reading & { extra: string[]; output: string }): string[] {
	return [...readingArgs(run), ...run.extra, '--metadata=citation-report=true', '--to=json', `--output=${run.output}`];
}

/**
 * Pandoc's arguments for formatting the citations, after the reading and a
 * plugin's own arguments: citeproc, then the filter that clears the paths it
 * needed, which the Word writer would otherwise keep as properties, user name
 * and all, and the style.
 */
export function citingArgs(run: { afterCiteproc: string; csl: string | null }): string[] {
	return ['--citeproc', `--lua-filter=${run.afterCiteproc}`, ...(run.csl ? [`--csl=${run.csl}`] : [])];
}

// A post for a website, which In the Open sends over Micropub: the same note,
// read the same way, made into a post instead of a file.

/**
 * What a post is sent as. Markdown to a site that takes the references
 * extension, with the reference list apart; HTML, finished, to any other,
 * with the reference list at its end.
 */
export type Post = 'markdown' | 'html';

/**
 * The frontmatter keys a post takes, and the only ones that leave with it:
 * what the site shows about it besides its text. Not `DOCUMENT_KEYS`, which
 * are what a document file holds.
 */
export const POST_KEYS = ['summary', 'categories', 'slug'] as const;

export interface PostProperties {
	summary: string | null;
	categories: string[];
	slug: string | null;
}

/** The note's properties a post takes, from `POST_KEYS`. Anything else in the frontmatter stays in the vault. */
export function postProperties(frontmatter: unknown): PostProperties {
	const properties = propertiesOf(frontmatter);
	const categories = properties.categories;
	return {
		summary: textOf(properties.summary),
		categories: (Array.isArray(categories) ? categories : typeof categories === 'string' ? [categories] : [])
			.filter((each): each is string => typeof each === 'string' && each.trim() !== '')
			.map((each) => each.trim()),
		slug: textOf(properties.slug),
	};
}

/**
 * A post's metadata for pandoc: its title, as `documentMetadata` finds it, and
 * the language, which citeproc writes the references in. As HTML, the heading
 * of the reference list at its end too; as Markdown there is no list in the
 * text to head, as the site gets it apart.
 */
export function postMetadata(frontmatter: unknown, heading: string | null, name: string, noteStyle: boolean, post: Post): Record<string, unknown> {
	const document = documentMetadata(frontmatter, heading, name, noteStyle);
	const metadata: Record<string, unknown> = { title: document.title };
	if (document.lang !== undefined) metadata.lang = document.lang;
	if (post === 'html') metadata['reference-section-title'] = document['reference-section-title'];
	return metadata;
}

export interface PostRun extends Reading {
	/** The filter that takes the reference list out of a Markdown post, on disk. */
	postReferences: string;
	/** The filter that clears the bibliography's and the style's paths after citeproc, on disk. */
	afterCiteproc: string;
	/** A `.csl` file, or null for pandoc's built-in style. */
	csl: string | null;
	/** Where the Markdown post's references go, as JSON, for `readReferences`. */
	references: string;
	output: string;
}

/**
 * Pandoc's arguments for a post. The note is read as for a document
 * (`reading`), and so are its citations; then:
 *
 * - Every heading a level down, as in Markdown export: the site shows the
 *   title as the page's one level 1 heading, and the post's start at 2.
 * - Markdown is GitHub's, which has footnotes, tables and strikethrough, and
 *   no raw HTML: a site that takes Markdown renders it its own way. Each
 *   citation links to its entry, `#ref-<key>`, and `post-references.lua`
 *   takes the entries out, into `references`, before `after-citeproc.lua`
 *   clears the bibliography it reads their DOIs from.
 * - HTML is finished for any site: citations as words, the reference list at
 *   the end, headed.
 * - Neither wraps lines: a site reflows the text itself.
 */
export function postArgs(post: Post, run: PostRun): string[] {
	const args = readingArgs(run);
	args.push('--shift-heading-level-by=1', '--wrap=none', '--citeproc');
	if (post === 'markdown') {
		args.push('--to=gfm-raw_html', '--metadata=link-citations=true', `--metadata=references-out=${run.references}`, `--lua-filter=${run.postReferences}`);
	} else {
		args.push('--to=html');
	}
	args.push(`--lua-filter=${run.afterCiteproc}`);
	if (run.csl) args.push(`--csl=${run.csl}`);
	args.push(`--output=${run.output}`);
	return args;
}

export type SlideRun = Pick<PostRun, 'obsidian' | 'filter' | 'afterCiteproc' | 'metadata' | 'bibliography' | 'csl' | 'resourcePath' | 'hardLineBreaks' | 'output'> & {
	/** The filter that makes the slides, on disk. */
	slides: string;
};

/**
 * Pandoc's arguments for a note read as slides, from `slidesOf`. The note is
 * read as for a document (`reading`), and so are its citations; then
 * `slides.lua` makes each slide, and its foot, out of what citeproc wrote.
 *
 * - The writer is `html5`, which keeps math as math: `obsidian.lua` writes it
 *   as code for `html`, a post, because a site draws none.
 * - No template: a plugin shows the slides in a window of its own.
 */
export function slideArgs(run: SlideRun): string[] {
	const args = readingArgs(run);
	args.push('--to=html5', '--wrap=none', '--citeproc', `--lua-filter=${run.afterCiteproc}`, `--lua-filter=${run.slides}`);
	if (run.csl) args.push(`--csl=${run.csl}`);
	args.push(`--output=${run.output}`);
	return args;
}

/** A work a Markdown post cites, as `post-references.lua` writes it. */
export interface Reference {
	key: string;
	/** Its formatted reference: inline CommonMark, emphasis and links. */
	text: string;
	/** Its DOI as a link, or its URL, or null. */
	url: string | null;
}

/** What to say when the file `post-references.lua` wrote isn't a list of references. */
const MALFORMED = "The reference list from pandoc isn't in the shape it should be. This is a bug. Please open an issue.";

/** The references `post-references.lua` wrote, in the order of the reference list. */
export function readReferences(json: string): Reference[] {
	const entries: unknown = JSON.parse(json);
	if (!Array.isArray(entries)) throw new Error(MALFORMED);
	return entries.map((entry: unknown) => {
		const { key, text, url } = (entry ?? {}) as Record<string, unknown>;
		if (typeof key !== 'string' || typeof text !== 'string') throw new Error(MALFORMED);
		return { key, text, url: typeof url === 'string' ? url : null };
	});
}
