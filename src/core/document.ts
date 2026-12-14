// How every plugin's pandoc run reads a note and cites, the check before it,
// and what pandoc's errors and a style mean.

import { propertiesOf } from './citations';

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
 * Whether one newline in the note is a line break, as Obsidian shows it: unless
 * its strict line breaks are on, which they are not by default, and pandoc
 * would join the lines. `app` is the vault's `app.json`, which holds the
 * setting, since the plugin API does not.
 */
export function lineBreaks(app: unknown): boolean {
	return propertiesOf(app).strictLineBreaks !== true;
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
 * and all, and the style. `between` are a plugin's own filters that read what
 * citeproc wrote before those paths are cleared, as In the Open's reference
 * list does.
 */
export function citingArgs(run: { afterCiteproc: string; csl: string | null; between?: readonly string[] }): string[] {
	return ['--citeproc', ...(run.between ?? []).map((filter) => `--lua-filter=${filter}`), `--lua-filter=${run.afterCiteproc}`, ...(run.csl ? [`--csl=${run.csl}`] : [])];
}
