// What pandoc is asked to make: the document's metadata and the command line.

export type Format = 'docx' | 'pdf' | 'md';

export const FORMATS: Record<Format, { name: string; extension: string }> = {
	docx: { name: 'Word', extension: 'docx' },
	pdf: { name: 'PDF', extension: 'pdf' },
	md: { name: 'Markdown', extension: 'md' },
};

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
	const properties = frontmatter !== null && typeof frontmatter === 'object' ? (frontmatter as Record<string, unknown>) : {};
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
 * The citation style and Word template a note asks for in its properties,
 * `csl` and `reference-doc`, as pandoc and Zettlr call them, or null for
 * each it doesn't: a chapter for a supervisor in one style, a paper for a
 * journal in another, with the journal's template. Only text counts.
 */
export function noteOverrides(frontmatter: unknown): { csl: string | null; referenceDoc: string | null } {
	const properties = frontmatter !== null && typeof frontmatter === 'object' ? (frontmatter as Record<string, unknown>) : {};
	const text = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);
	return { csl: text(properties.csl), referenceDoc: text(properties['reference-doc']) };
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
	const engine = /^'([^']+)' not found\. Please select a different --pdf-engine/m.exec(stderr)?.[1];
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

export interface Run {
	/** The filter for Obsidian's syntax that is not about citations, on disk. */
	obsidian: string;
	/** The citation filter, on disk. */
	filter: string;
	/** The filter that clears the bibliography's and the style's paths after citeproc, on disk. */
	afterCiteproc: string;
	/** `MARKDOWN_TEMPLATE`, on disk. */
	template: string;
	/** The folder holding Open Sans, on disk. */
	fonts: string;
	/** The document's metadata, as JSON on disk. */
	metadata: string;
	/** Each linked note's citation key, from `prepare`, as JSON on disk, for the filter. */
	citationKeys: string;
	/** The bibliography, on disk, or null to export without citations. */
	bibliography: string | null;
	/** A `.csl` file, or null for pandoc's built-in style. */
	csl: string | null;
	/** Where pandoc looks for images: folders as `Pandoc.see` gives them, joined with `Pandoc.delimiter`. */
	resourcePath: string;
	/** Whether one newline is a line break, from `lineBreaks`. */
	hardLineBreaks: boolean;
	/** The Word template, on disk, or null for pandoc's own styles. */
	referenceDoc: string | null;
	/** Pandoc arguments of your own, from `splitArgs`, none of them `refused`. */
	extra: string[];
	/**
	 * The PDF engine when your arguments name none: xelatex, or typst for a
	 * computer without TeX. Unset is xelatex.
	 */
	pdfEngine?: 'xelatex' | 'typst';
	output: string;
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
function reading(run: Reading): string[] {
	const breaks = run.hardLineBreaks ? '+hard_line_breaks' : '';
	const args = [
		`--from=markdown+wikilinks_title_after_pipe+mark+lists_without_preceding_blankline${breaks}-yaml_metadata_block-simple_tables-multiline_tables-blank_before_blockquote-blank_before_header-implicit_figures-raw_tex`,
		`--metadata-file=${run.metadata}`,
		`--lua-filter=${run.obsidian}`,
		`--lua-filter=${run.filter}`,
		`--metadata=citation-keys=${run.citationKeys}`,
	];
	if (run.bibliography) args.push(`--bibliography=${run.bibliography}`);
	args.push(`--resource-path=${run.resourcePath}`);
	return args;
}

/** What every run reads a note with. */
type Reading = Pick<Run, 'hardLineBreaks' | 'metadata' | 'citationKeys' | 'obsidian' | 'filter' | 'bibliography' | 'resourcePath'>;

/**
 * Pandoc's arguments for the check before a run: the note read as the run
 * will read it, your arguments, so a `--bibliography` of yours counts, and the
 * filter's report of the links it turned into words, written to `lost`
 * (`readLostReport`). No citeproc, and pandoc's own reading of the document,
 * as JSON, goes to `output`, which nobody reads.
 */
export function checkArgs(run: Reading & Pick<Run, 'extra'> & { lost: string; output: string }): string[] {
	return [...reading(run), ...run.extra.filter((arg) => !CITATION_COMMANDS.includes(arg)), `--metadata=lost-citations-out=${run.lost}`, '--to=json', `--output=${run.output}`];
}

/**
 * Pandoc's arguments for one format: the note read as every run reads it
 * (`reading`), then what the format needs.
 *
 * The order matters: pandoc runs filters and citeproc in the order they are
 * given, and citeproc can only resolve citations the filter has already made.
 *
 * - Every format renders citations and a reference list with citeproc, in
 *   the chosen style.
 * - Markdown has its title as a heading on top, and every other heading,
 *   References too, a level under it. Shifted by pandoc rather than in
 *   `liftHeadings`, because citeproc adds References after the note is read.
 */
export function pandocArgs(format: Format, run: Run): string[] {
	const args = reading(run);
	if (format === 'docx' && run.referenceDoc) args.push(`--reference-doc=${run.referenceDoc}`);
	if (format === 'pdf') {
		// xelatex rather than pandoc's default pdflatex, which stops at any
		// Unicode character its input encoding has not been set up for, or
		// typst. An engine of yours replaces it.
		const own = pdfEngineIn(run.extra);
		const engine = own ?? run.pdfEngine ?? 'xelatex';
		if (own === null) args.push(`--pdf-engine=${engine}`);
		if (engine === 'typst') args.push(...typstLook(run));
		if (LATEX_ENGINES.has(engine)) args.push(...latexLook(run));
	}
	if (format === 'md') {
		// Text for pasting elsewhere, so none of pandoc's own syntax: no `{=html}`
		// or `{#id .class}`, no divs or spans. Highlights as Obsidian writes them.
		args.push('--to=markdown+mark-bracketed_spans-fenced_divs-native_divs-native_spans-raw_html-raw_attribute-header_attributes');
		args.push('--standalone', `--template=${run.template}`, '--shift-heading-level-by=1');
	}

	// Yours after these, so an option of yours wins over its default here, and
	// before citeproc, so a filter of yours, such as pandoc-crossref, runs where
	// it has to: after these filters and before citations are rendered. Not
	// LaTeX's citation commands, left from the LaTeX export in someone's
	// arguments: citations are rendered with citeproc, and a PDF would stop at
	// a bibliography its LaTeX never had.
	args.push(...run.extra.filter((arg) => !CITATION_COMMANDS.includes(arg)));

	// Citeproc needs the paths, and the file never does: the Word writer would
	// keep them as properties, user name and all.
	args.push('--citeproc', `--lua-filter=${run.afterCiteproc}`);
	if (run.csl) args.push(`--csl=${run.csl}`);

	args.push(`--output=${run.output}`);
	return args;
}

const RAGGED_FOOTNOTES = '\\makeatletter\\AtBeginDocument{\\let\\dc@makefntext\\@makefntext\\renewcommand\\@makefntext[1]{\\dc@makefntext{\\raggedright#1}}}\\makeatother';

/** The options that chose LaTeX's citation commands, for the LaTeX export there was. */
const CITATION_COMMANDS = ['--natbib', '--biblatex'];

/**
 * Open Sans from `folder`, through fontspec. The path is written with forward
 * slashes, which TeX reads on Windows too, and detokenized, so a `~` in it, as
 * in a Windows short name, stays a character.
 */
/** The PDF engines that are LaTeX, which the LaTeX lines in `latexLook` are for. */
const LATEX_ENGINES = new Set(['xelatex', 'lualatex', 'pdflatex', 'latexmk', 'tectonic']);

/**
 * The PDF engine your arguments name, `--pdf-engine=typst` or a path to
 * one, by its name, or null. The last one counts, as for pandoc.
 */
export function pdfEngineIn(extra: string[]): string | null {
	let engine: string | null = null;
	extra.forEach((arg, i) => {
		const value = arg.startsWith('--pdf-engine=') ? arg.slice('--pdf-engine='.length) : arg === '--pdf-engine' ? (extra[i + 1] ?? null) : null;
		if (value !== null) engine = value.replace(/\\/g, '/').split('/').pop()?.replace(/\.exe$/i, '').toLowerCase() ?? value;
	});
	return engine;
}

/**
 * Which PDF engine to run: yours, when your arguments name one; otherwise
 * xelatex, or typst on a computer without TeX, which is a small program
 * where a TeX distribution is gigabytes; or none, when neither is there.
 * `onPath` says where a program is, or null.
 */
export function choosePdfEngine(extra: string[], onPath: (name: string) => string | null): { kind: 'yours' } | { kind: 'found'; engine: 'xelatex' | 'typst' } | { kind: 'none' } {
	if (pdfEngineIn(extra) !== null) return { kind: 'yours' };
	if (onPath('xelatex') !== null) return { kind: 'found', engine: 'xelatex' };
	if (onPath('typst') !== null) return { kind: 'found', engine: 'typst' };
	return { kind: 'none' };
}

/** How a PDF looks through LaTeX. */
function latexLook(run: Pick<Run, 'extra' | 'fonts'>): string[] {
	const args: string[] = [];
	// Open Sans rather than LaTeX's Latin Modern, whose hairline strokes look
	// grey and soft on a screen. Bundled, because few machines have it and
	// xelatex stops at a font it cannot find. A font of yours replaces it.
	if (!setsVariable(run.extra, 'mainfont')) args.push(...openSans(run.fonts));
	// A4, the paper nearly everywhere but North America, where pandoc's
	// LaTeX leaves it at the class's letter. A size of yours replaces it.
	if (!setsVariable(run.extra, 'papersize')) args.push('--variable=papersize=a4');
	// Left-aligned, where justifying stretches the spaces and hyphenates, and
	// one space after a full stop or colon, where LaTeX puts a wider one.
	// Footnotes too, which LaTeX resets to justified: in the command that sets
	// each one, and only once the document begins, since footnotehyper, which
	// pandoc loads for a table, reads that command then and stops at any
	// other than its class's.
	args.push('--variable=header-includes=\\frenchspacing', '--variable=header-includes=\\raggedright', `--variable=header-includes=${RAGGED_FOOTNOTES}`);
	return args;
}

/**
 * How a PDF looks through typst, as near as it gets to LaTeX's: Open Sans,
 * from the folder it was written to, and A4. Typst sets text left-aligned,
 * with one space after a full stop, by itself. LaTeX's lines would go into
 * its document as they are, so none of them.
 */
function typstLook(run: Pick<Run, 'extra' | 'fonts'>): string[] {
	const args: string[] = [];
	if (!setsVariable(run.extra, 'mainfont')) args.push('--variable=mainfont=Open Sans', `--pdf-engine-opt=--font-path=${run.fonts}`);
	if (!setsVariable(run.extra, 'papersize')) args.push('--variable=papersize=a4');
	return args;
}

function openSans(folder: string): string[] {
	const path = folder.replace(/\\/g, '/').replace(/\/?$/, '/');
	const options = [`Path={\\detokenize{${path}}}`, 'Extension=.ttf', 'UprightFont=*-Regular', 'ItalicFont=*-Italic', 'BoldFont=*-Bold', 'BoldItalicFont=*-BoldItalic'];
	return ['--variable=mainfont=OpenSans', ...options.map((option) => `--variable=mainfontoptions=${option}`)];
}

/**
 * Whether your own arguments set a template variable, such as the main font.
 * Pandoc's variables override its metadata, so a default here would win over
 * your `-M mainfont`, and join your `-V mainfont` as a list.
 */
function setsVariable(extra: string[], name: string): boolean {
	const value = new RegExp(`^${name}[=:]`);
	const option = new RegExp(`^(-V|-M|--variable=|--metadata=)${name}[=:]`);
	return extra.some((arg, i) => option.test(arg) || (value.test(arg) && ['-V', '-M', '--variable', '--metadata'].includes(extra[i - 1] ?? '')));
}

/**
 * The Pandoc arguments setting, as arguments: split at spaces, with quotes,
 * single or double, holding a value with spaces together, and `~` at the start
 * of a path as the home folder. A backslash is only a backslash, so a Windows
 * path is written as it is.
 */
export function splitArgs(value: string, home: string): string[] {
	const args: string[] = [];
	let arg: string | null = null;
	let quote: string | null = null;
	for (const char of value) {
		if (quote !== null) {
			if (char === quote) quote = null;
			else arg += char;
		} else if (char === '"' || char === "'") {
			quote = char;
			arg ??= '';
		} else if (/\s/.test(char)) {
			if (arg !== null) args.push(arg);
			arg = null;
		} else {
			arg = (arg ?? '') + char;
		}
	}
	if (arg !== null) args.push(arg);
	return args.map((each) => each.replace(/^~(?=\/|$)/, home).replace(/^(--[\w-]+=)~(?=\/)/, `$1${home}`));
}

// What Due Credit decides itself, or what would break a promise it makes, and
// why, by the options that do it: long ones by name, short ones with or
// without their value attached.
const REFUSED: [string[], string][] = [
	[['-o', '--output'], 'the save dialog picks where the file goes, and keeps it out of your vault'],
	[['-f', '-r', '--from', '--read'], 'Due Credit reads the note the way Obsidian writes it'],
	[['-t', '-w', '--to', '--write'], 'the export command you run picks the format'],
	[['-d', '--defaults'], 'a defaults file could change everything Due Credit sets up, including where the file goes'],
	[['--extract-media', '--log'], 'it writes a file of its own, and that file could end up in your vault'],
	[['-h', '--help', '-v', '--version', '-D', '--print-default-template', '--print-default-data-file', '--print-highlight-style', '--list-input-formats', '--list-output-formats', '--list-extensions', '--list-highlight-languages', '--list-highlight-styles', '--dump-args', '--bash-completion'], "it only prints something, and doesn't export anything"],
];

/** Pandoc's short options that take a value: in a bundle, the rest of it is the value. */
const VALUED = new Set(['f', 'r', 't', 'w', 'o', 'M', 'd', 'V', 'H', 'B', 'A', 'F', 'L', 'T', 'c', 'D']);

/**
 * Whether an argument gives pandoc an option, as pandoc reads it. A long one
 * by its name or any part of it from the start, since pandoc takes one that
 * names only that option, and turns down one that names several. A short one
 * anywhere in a bundle, `-sd x.yaml` being `-s -d x.yaml`, up to the first
 * that takes a value, whose value is the rest: `-Mdate=2024` is no `-d`.
 */
function gives(arg: string, option: string): boolean {
	if (arg.startsWith('--')) {
		const name = arg.slice(2).split('=')[0] ?? '';
		return option.startsWith('--') && name !== '' && option.startsWith(`--${name}`);
	}
	if (!arg.startsWith('-') || option.startsWith('--')) return false;
	for (const letter of arg.slice(1)) {
		if (`-${letter}` === option) return true;
		if (VALUED.has(letter)) return false;
	}
	return false;
}

/**
 * The bibliographies your own arguments give pandoc, with `--bibliography`, or
 * as metadata with `-M bibliography=…`, written however pandoc takes them, so
 * the check can read their keys too. Pandoc reads the metadata ones only when
 * no `--bibliography` is given, in `args` or by the plugin itself (`given`).
 */
export function bibliographiesIn(args: string[], given = false): string[] {
	const options: string[] = [];
	const metadata: string[] = [];
	args.forEach((arg, at) => {
		if (gives(arg, '--bibliography')) {
			const value = arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : args[at + 1];
			if (value) options.push(value);
			return;
		}
		if (!gives(arg, '--metadata') && !gives(arg, '-M')) return;
		// The value is attached, `-Mkey=…`, `-sMkey=…` or `--metadata=key=…`, or
		// the next argument. `gives` found the M before any letter taking a value.
		const attached = arg.startsWith('--') ? (arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : '') : arg.slice(arg.indexOf('M') + 1);
		const value = attached || args[at + 1] || '';
		const bibliography = /^bibliography[=:](.+)$/.exec(value)?.[1];
		if (bibliography) metadata.push(bibliography);
	});
	return options.length > 0 || given ? options : metadata;
}

/** The first argument Due Credit will not pass on, and why, or null. */
export function refused(args: string[]): { arg: string; why: string } | null {
	for (const arg of args) {
		for (const [options, why] of REFUSED) {
			if (options.some((option) => gives(arg, option))) return { arg, why };
		}
	}
	return null;
}

/**
 * The files pandoc would read instead of the note, from `pandoc --dump-args`
 * with the extra arguments: the output on its first line, then the inputs, `-`
 * for standard input. A word pandoc does not take as an option's value is a
 * file to read, and the export would be of that file.
 */
export function inputFiles(dump: string): string[] {
	return dump
		.split(/\r?\n/)
		.slice(1)
		.map((line) => line.trim())
		.filter((line) => line !== '' && line !== '-');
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
	const properties = frontmatter !== null && typeof frontmatter === 'object' ? (frontmatter as Record<string, unknown>) : {};
	const text = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);
	const categories = properties.categories;
	return {
		summary: text(properties.summary),
		categories: (Array.isArray(categories) ? categories : typeof categories === 'string' ? [categories] : [])
			.filter((each): each is string => typeof each === 'string' && each.trim() !== '')
			.map((each) => each.trim()),
		slug: text(properties.slug),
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

export interface PostRun {
	/** The filter for Obsidian's syntax that is not about citations, on disk. */
	obsidian: string;
	/** The citation filter, on disk. */
	filter: string;
	/** The filter that takes the reference list out of a Markdown post, on disk. */
	postReferences: string;
	/** The filter that clears the bibliography's and the style's paths after citeproc, on disk. */
	afterCiteproc: string;
	/** The post's metadata, from `postMetadata`, as JSON on disk. */
	metadata: string;
	/** Each linked note's citation key, from `prepare`, as JSON on disk, for the filter. */
	citationKeys: string;
	/** The bibliography, on disk, or null to post without citations. */
	bibliography: string | null;
	/** A `.csl` file, or null for pandoc's built-in style. */
	csl: string | null;
	/** Where pandoc looks for images: folders as `Pandoc.see` gives them, joined with `Pandoc.delimiter`. */
	resourcePath: string;
	/** Whether one newline is a line break, from `lineBreaks`. */
	hardLineBreaks: boolean;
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
	const args = reading(run);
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

export type SlideRun = Pick<PostRun, 'obsidian' | 'filter' | 'afterCiteproc' | 'metadata' | 'citationKeys' | 'bibliography' | 'csl' | 'resourcePath' | 'hardLineBreaks' | 'output'> & {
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
	const args = reading(run);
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
