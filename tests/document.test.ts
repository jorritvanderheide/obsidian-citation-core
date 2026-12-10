import { describe, expect, it } from 'vitest';
import { documentMetadata, lineBreaks, noteStyle, postArgs, postMetadata, postProperties, readReferences, styleTitle, explainPandocError, pandocFailure, citingArgs, readingArgs } from '../src/core/document';

describe('documentMetadata', () => {
	it('takes the title from the heading first, then the property, then the name', () => {
		expect(documentMetadata({ title: 'Property' }, 'Heading', 'name', false).title).toBe('Heading');
		expect(documentMetadata({ title: 'Property' }, null, 'name', false).title).toBe('Property');
		expect(documentMetadata({ title: ' ' }, null, 'name', false).title).toBe('name');
		expect(documentMetadata(null, null, 'name', false).title).toBe('name');
	});

	it('passes on only the keys pandoc uses, so vault metadata stays out of the file', () => {
		const metadata = documentMetadata({ tags: ['secret'], reading: 'queued', lang: 'nl', author: ['A', 'B'] }, 'T', 'n', false);
		expect(metadata).toEqual({ title: 'T', 'reference-section-title': 'References', lang: 'nl', author: ['A', 'B'] });
	});

	it('lets a note head its references in its own language', () => {
		expect(documentMetadata({ 'reference-section-title': 'Bronnen' }, null, 'n', false)['reference-section-title']).toBe('Bronnen');
	});

	it('heads the list Bibliography under a style that cites in footnotes', () => {
		expect(documentMetadata(null, null, 'n', true)['reference-section-title']).toBe('Bibliography');
		expect(documentMetadata({ 'reference-section-title': 'Bronnen' }, null, 'n', true)['reference-section-title']).toBe('Bronnen');
	});
});

// What pandoc 3.11 and TeX Live printed, for each failure.
const MISSING_PACKAGE = "Error producing PDF.\n! LaTeX Error: File `nosuchpkgxyz.sty' not found.\n\nType X to quit or <RETURN> to proceed,\nor enter new name. (Default extension: sty)\n\nEnter file name: \n! Emergency stop.\n<read *> \n         \nl.52 \\usepackage";
const MISSING_FONT = 'Error producing PDF.\n! Package fontspec Error: \n(fontspec)                The font "No Such Font" cannot be found; this may\n(fontspec)                be but usually is not a fontspec bug.';
const MISSING_ENGINE = "'xelatex' not found. Please select a different --pdf-engine or install 'xelatex'";

describe('explainPandocError', () => {
	it('names a LaTeX package the TeX distribution lacks', () => {
		expect(explainPandocError(MISSING_PACKAGE)).toContain('the LaTeX package nosuchpkgxyz');
		expect(explainPandocError(MISSING_PACKAGE)).toContain('tlmgr install nosuchpkgxyz');
	});

	it('names a font that is not installed', () => {
		expect(explainPandocError(MISSING_FONT)).toContain('the font No Such Font');
	});

	it('names a PDF engine pandoc cannot find', () => {
		expect(explainPandocError(MISSING_ENGINE)).toContain('The PDF needs xelatex');
		expect(explainPandocError('typst not found. Please select a different --pdf-engine or install typst')).toContain('The PDF needs typst');
	});

	it('knows nothing of any other failure', () => {
		expect(explainPandocError('pandoc: some other problem')).toBeNull();
	});
});

describe('pandocFailure', () => {
	it('puts the meaning first and the start of what pandoc said after it', () => {
		const message = pandocFailure(MISSING_PACKAGE);
		expect(message.startsWith("Your TeX distribution doesn't have")).toBe(true);
		expect(message).toContain('Pandoc said: Error producing PDF.');
		expect(message).not.toContain('l.52');
		expect(message.endsWith('…')).toBe(true);
	});

	it('gives anything else as pandoc said it', () => {
		expect(pandocFailure('  pandoc: some other problem\n')).toBe('pandoc: some other problem');
	});
});

describe('styleTitle', () => {
	it('reads the title in the style’s info, as Zotero lists it', () => {
		const csl = '<?xml version="1.0"?>\n<style class="in-text">\n  <info>\n    <title>American Psychological Association 7th edition</title>\n    <title-short>APA</title-short>\n  </info>\n</style>';
		expect(styleTitle(csl)).toBe('American Psychological Association 7th edition');
	});

	it('undoes XML’s escapes, and finds no title outside the info', () => {
		expect(styleTitle('<info><title>Taylor &amp; Francis &#8211; Harvard</title></info>')).toBe('Taylor & Francis – Harvard');
		expect(styleTitle('<macro><title>Not this</title></macro>')).toBeNull();
	});
});

describe('noteStyle', () => {
	it('reads the class of the style element', () => {
		expect(noteStyle('<?xml version="1.0"?>\n<style xmlns="http://purl.org/net/xbiblio/csl"\n  class="note" version="1.0">')).toBe(true);
		expect(noteStyle("<style class='note'>")).toBe(true);
		expect(noteStyle('<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">')).toBe(false);
		expect(noteStyle('<style class="in-text"><info><title>Notes and more</title></info><citation><layout class="note">')).toBe(false);
	});
});

describe('lineBreaks', () => {
	it('breaks lines unless strict line breaks are on, which by default they are not', () => {
		expect([null, {}, { strictLineBreaks: false }, 'broken'].map(lineBreaks)).toEqual([true, true, true, true]);
		expect(lineBreaks({ strictLineBreaks: true })).toBe(false);
	});
});

describe('a post', () => {
	it('takes only the properties a post has, so the rest of the frontmatter stays in the vault', () => {
		expect(postProperties({ summary: ' Why. ', categories: ['tech', ' ', 3, 'garden'], slug: 'quiet', tags: ['secret'] })).toEqual({ summary: 'Why.', categories: ['tech', 'garden'], slug: 'quiet' });
		expect(postProperties({ categories: 'tech' })).toEqual({ summary: null, categories: ['tech'], slug: null });
		expect(postProperties(null)).toEqual({ summary: null, categories: [], slug: null });
	});

	it('gives pandoc the title and language, and a heading for the references only as HTML', () => {
		const frontmatter = { title: 'T', lang: 'nl', author: 'A', tags: ['secret'] };
		expect(postMetadata(frontmatter, null, 'n', false, 'markdown')).toEqual({ title: 'T', lang: 'nl' });
		expect(postMetadata(frontmatter, null, 'n', false, 'html')).toEqual({ title: 'T', lang: 'nl', 'reference-section-title': 'References' });
		expect(postMetadata(null, 'Heading', 'n', true, 'html')['reference-section-title']).toBe('Bibliography');
	});

	it('reads the note exactly as an export does, so a note reads the same on a site', () => {
		for (const hardLineBreaks of [false, true]) {
			const shared = { obsidian: 'o.lua', filter: 'f.lua', afterCiteproc: 'a.lua', metadata: 'm.json', bibliography: 'l.bib', csl: null, resourcePath: '.', hardLineBreaks, output: 'out' };
			const post = postArgs('html', { ...shared, postReferences: 'p.lua', references: 'r.json' });
			const reading = readingArgs(shared);
			expect(post.slice(0, reading.length)).toEqual(reading);
		}
	});

	it('runs the references filter after citeproc and before the paths are cleared, as Markdown only', () => {
		const run = { obsidian: 'o.lua', filter: 'f.lua', postReferences: 'p.lua', afterCiteproc: 'a.lua', metadata: 'm.json', bibliography: 'l.bib', csl: null, resourcePath: '.', hardLineBreaks: false, references: 'r.json', output: 'out' };
		const markdown = postArgs('markdown', run);
		expect(markdown.indexOf('--citeproc')).toBeLessThan(markdown.indexOf('--lua-filter=p.lua'));
		expect(markdown.indexOf('--lua-filter=p.lua')).toBeLessThan(markdown.indexOf('--lua-filter=a.lua'));
		expect(markdown).toContain('--to=gfm-raw_html');
		expect(markdown[0]).toMatch(/-implicit_figures-raw_tex$/);
		expect(markdown).toContain('--metadata=references-out=r.json');
		const html = postArgs('html', run);
		expect(html).toContain('--to=html');
		expect(html).not.toContain('--lua-filter=p.lua');
		expect(html).not.toContain('--metadata=link-citations=true');
	});

	it('reads the references the filter wrote, and refuses what it did not', () => {
		expect(readReferences('[{"key":"a","text":"A.","url":"https://x"},{"key":"b","text":"B."}]')).toEqual([
			{ key: 'a', text: 'A.', url: 'https://x' },
			{ key: 'b', text: 'B.', url: null },
		]);
		expect(() => readReferences('{}')).toThrow();
		expect(() => readReferences('[{"text":"A."}]')).toThrow();
	});
});


describe('readingArgs and citingArgs', () => {
	const reading = { obsidian: '/tmp/o.lua', filter: '/tmp/f.lua', metadata: '/tmp/m.json', bibliography: '/v/lib.bib', resourcePath: '/v', hardLineBreaks: false };

	it('read the note as Obsidian shows it, the filters in order, with the metadata and the bibliography', () => {
		const args = readingArgs(reading);
		expect(args[0]).toBe('--from=markdown+wikilinks_title_after_pipe+mark+lists_without_preceding_blankline-yaml_metadata_block-simple_tables-multiline_tables-blank_before_blockquote-blank_before_header-implicit_figures-raw_tex');
		expect(args.indexOf('--lua-filter=/tmp/o.lua')).toBeLessThan(args.indexOf('--lua-filter=/tmp/f.lua'));
		expect(args).toContain('--metadata-file=/tmp/m.json');
		expect(args).toContain('--bibliography=/v/lib.bib');
		expect(readingArgs({ ...reading, bibliography: null }).some((arg) => arg.startsWith('--bibliography'))).toBe(false);
	});

	it('read one newline as a line break when Obsidian does', () => {
		expect(readingArgs({ ...reading, hardLineBreaks: true })[0]).toMatch(/^--from=markdown\+wikilinks_title_after_pipe\+mark\+lists_without_preceding_blankline\+hard_line_breaks-/);
		expect(readingArgs(reading)[0]).not.toContain('hard_line_breaks');
	});

	it('format the citations with citeproc, then clear its paths, with the style if there is one', () => {
		expect(citingArgs({ afterCiteproc: '/tmp/a.lua', csl: null })).toEqual(['--citeproc', '--lua-filter=/tmp/a.lua']);
		expect(citingArgs({ afterCiteproc: '/tmp/a.lua', csl: '/s/apa.csl' })).toEqual(['--citeproc', '--lua-filter=/tmp/a.lua', '--csl=/s/apa.csl']);
	});
});
