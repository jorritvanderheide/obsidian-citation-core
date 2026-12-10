import { describe, expect, it } from 'vitest';
import { bibliographiesIn, documentMetadata, inputFiles, lineBreaks, noteStyle, pandocArgs, postArgs, postMetadata, postProperties, readReferences, refused, splitArgs, styled, styleTitle, explainPandocError, noteOverrides, pandocFailure, pdfEngineIn, choosePdfEngine, type Run } from '../src/core/document';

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

describe('pdfEngineIn', () => {
	it('reads the engine your arguments name, the last one, by its name', () => {
		expect(pdfEngineIn(['--toc', '--pdf-engine=typst'])).toBe('typst');
		expect(pdfEngineIn(['--pdf-engine', 'C:\\TeX\\bin\\LuaLaTeX.exe'])).toBe('lualatex');
		expect(pdfEngineIn(['--pdf-engine=xelatex', '--pdf-engine=/opt/typst'])).toBe('typst');
		expect(pdfEngineIn(['--toc'])).toBeNull();
	});
});

describe('choosePdfEngine', () => {
	const on = (...names: string[]) => (name: string) => (names.includes(name) ? `/bin/${name}` : null);

	it('takes xelatex, then typst, then says there is none', () => {
		expect(choosePdfEngine([], on('xelatex', 'typst'))).toEqual({ kind: 'found', engine: 'xelatex' });
		expect(choosePdfEngine([], on('typst'))).toEqual({ kind: 'found', engine: 'typst' });
		expect(choosePdfEngine([], on())).toEqual({ kind: 'none' });
	});

	it('leaves it to an engine of yours, found or not', () => {
		expect(choosePdfEngine(['--pdf-engine=lualatex'], on())).toEqual({ kind: 'yours' });
	});
});

describe('noteOverrides', () => {
	it('reads a note’s own style and Word template', () => {
		expect(noteOverrides({ csl: ' ieee ', 'reference-doc': 'Templates/journal.docx', title: 'T' })).toEqual({ csl: 'ieee', referenceDoc: 'Templates/journal.docx' });
	});

	it('reads null for what a note leaves out, leaves empty, or gives as anything but text', () => {
		expect(noteOverrides({ csl: '', 'reference-doc': ['a.docx'] })).toEqual({ csl: null, referenceDoc: null });
		expect(noteOverrides(null)).toEqual({ csl: null, referenceDoc: null });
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

describe('styled', () => {
	it('is every format but LaTeX, whose class styles its citations', () => {
		expect((['docx', 'pdf', 'md', 'tex'] as const).map(styled)).toEqual([true, true, true, false]);
	});
});

describe('lineBreaks', () => {
	it('breaks lines unless strict line breaks are on, which by default they are not', () => {
		expect([null, {}, { strictLineBreaks: false }, 'broken'].map(lineBreaks)).toEqual([true, true, true, true]);
		expect(lineBreaks({ strictLineBreaks: true })).toBe(false);
	});
});

describe('splitArgs', () => {
	it('splits at spaces, keeping a quoted value together', () => {
		expect(splitArgs(' --toc  -V "geometry:margin=2.5cm" -M \'title=A B\' ', '/home/a')).toEqual(['--toc', '-V', 'geometry:margin=2.5cm', '-M', 'title=A B']);
		expect(splitArgs('', '/home/a')).toEqual([]);
		expect(splitArgs('-M title=""', '/home/a')).toEqual(['-M', 'title=']);
	});

	it('reads ~ at the start of a path as the home folder, and a backslash as itself', () => {
		expect(splitArgs('--lua-filter=~/f.lua --filter ~/bin/x --csl=C:\\s\\apa.csl a~b', '/home/a')).toEqual([
			'--lua-filter=/home/a/f.lua',
			'--filter',
			'/home/a/bin/x',
			'--csl=C:\\s\\apa.csl',
			'a~b',
		]);
	});
});

describe('refused', () => {
	it('refuses what Due Credit decides, with or without a value attached', () => {
		for (const arg of ['-o', '-oout.docx', '--output=x.docx', '-f', '-fmarkdown', '--from=gfm', '--read', '-t', '-tdocx', '--to=html', '-w', '-d', '--defaults=x.yaml', '--extract-media=m', '--log=l.json', '--help', '-v', '--list-extensions=markdown', '--dump-args', '-D']) {
			expect(refused(['--toc', arg])?.arg).toBe(arg);
		}
	});

	it('passes on everything else, including options that only look alike', () => {
		expect(refused(['--toc', '--toc-depth=2', '-V', 'x=1', '-N', '--number-sections', '--filter', 'pandoc-crossref', '--pdf-engine=lualatex', '--top-level-division=chapter', '-M', 'lang=nl'])).toBeNull();
	});

	it('says why', () => {
		expect(refused(['-o', 'x'])?.why).toContain('save dialog');
	});

	// Pandoc takes a long option by any prefix that names only it, and reads
	// short options run together, `-sd x.yaml`, as each of them.
	it('refuses an option shortened, or bundled after a flag', () => {
		for (const arg of ['--extr=m', '--ou=x.docx', '--defa=x.yaml', '--outp', '-sd', '-sdx.yaml', '-Nd', '-Cso', '-psto', '-sr']) {
			expect(refused([arg])?.arg).toBe(arg);
		}
	});

	it('reads the rest of a bundle after an option that takes a value as that value', () => {
		expect(refused(['-Mdate=2024', '-Vdocumentclass=book', '-Lfilter-to.lua', '-T', 'dot', '-Ffoo'])).toBeNull();
	});

	// Options for the runtime pandoc runs on, like +RTS -N4 for speed, go through:
	// refusing them would stop exports that worked, and the ones that write a file
	// do no more than a --lua-filter of yours could.
	it('passes on options for the runtime pandoc runs on', () => {
		expect(refused(['+RTS', '-N4', '-RTS'])).toBeNull();
	});
});

describe('inputFiles', () => {
	it('reads the files after the output, and not standard input', () => {
		expect(inputFiles('-\n-\n')).toEqual([]);
		expect(inputFiles('-\nnotes.md\n')).toEqual(['notes.md']);
	});
});

describe('pandocArgs', () => {
	const run: Run = { obsidian: '/tmp/o.lua', filter: '/tmp/f.lua', afterCiteproc: '/tmp/a.lua', template: '/tmp/t.md', fonts: '/tmp/fonts', metadata: '/tmp/m.json', bibliographies: ['/v/lib.bib'], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: '/v', output: '/out/n.docx' };

	it('runs the filter before citeproc, which can only cite what the filter made', () => {
		const args = pandocArgs('docx', run);
		expect(args.indexOf('--lua-filter=/tmp/f.lua')).toBeLessThan(args.indexOf('--citeproc'));
		expect(args[0]).toBe('--from=markdown+wikilinks_title_after_pipe+mark+lists_without_preceding_blankline-yaml_metadata_block-simple_tables-multiline_tables-blank_before_blockquote-blank_before_header-implicit_figures-raw_tex');
		expect(args.indexOf('--lua-filter=/tmp/o.lua')).toBeLessThan(args.indexOf('--lua-filter=/tmp/f.lua'));
		expect(args).toContain('--metadata-file=/tmp/m.json');
		expect(args.at(-1)).toBe('--output=/out/n.docx');
	});

	it('clears the paths after citeproc, which is the last to need them', () => {
		const args = pandocArgs('docx', run);
		expect(args.indexOf('--lua-filter=/tmp/a.lua')).toBeGreaterThan(args.indexOf('--citeproc'));
		expect(pandocArgs('tex', run)).not.toContain('--lua-filter=/tmp/a.lua');
	});

	it('reads one newline as a line break when Obsidian does', () => {
		expect(pandocArgs('docx', { ...run, hardLineBreaks: true })[0]).toMatch(/^--from=markdown\+wikilinks_title_after_pipe\+mark\+lists_without_preceding_blankline\+hard_line_breaks-/);
		expect(pandocArgs('docx', run)[0]).not.toContain('hard_line_breaks');
	});

	it('passes a Word template to a Word export only', () => {
		expect(pandocArgs('docx', { ...run, referenceDoc: '/t/uni.docx' })).toContain('--reference-doc=/t/uni.docx');
		expect(pandocArgs('pdf', { ...run, referenceDoc: '/t/uni.docx' }).some((arg) => arg.startsWith('--reference-doc'))).toBe(false);
		expect(pandocArgs('docx', run).some((arg) => arg.startsWith('--reference-doc'))).toBe(false);
	});

	it('puts your arguments after its own options and before citeproc', () => {
		const args = pandocArgs('pdf', { ...run, extra: ['--pdf-engine=lualatex', '--filter', 'pandoc-crossref'] });
		expect(args).not.toContain('--pdf-engine=xelatex');
		expect(args.indexOf('--filter')).toBeGreaterThan(args.indexOf('--lua-filter=/tmp/f.lua'));
		expect(args.indexOf('--filter')).toBeLessThan(args.indexOf('--citeproc'));
		expect(args.at(-1)).toBe('--output=/out/n.docx');
		const tex = pandocArgs('tex', { ...run, extra: ['--toc'] });
		expect(tex.indexOf('--toc')).toBeLessThan(tex.indexOf('--natbib'));
	});

	it('passes a style when there is one', () => {
		expect(pandocArgs('docx', { ...run, csl: '/s/apa.csl' })).toContain('--csl=/s/apa.csl');
	});

	it('makes PDF with xelatex', () => {
		expect(pandocArgs('pdf', run)).toContain('--pdf-engine=xelatex');
	});

	it('makes PDF with typst when asked, in Open Sans on A4, without LaTeX’s lines', () => {
		const args = pandocArgs('pdf', { ...run, pdfEngine: 'typst' });
		expect(args).toContain('--pdf-engine=typst');
		expect(args).toContain('--variable=mainfont=Open Sans');
		expect(args).toContain('--pdf-engine-opt=--font-path=/tmp/fonts');
		expect(args).toContain('--variable=papersize=a4');
		expect(args.some((arg) => arg.startsWith('--variable=header-includes') || arg.startsWith('--variable=mainfontoptions'))).toBe(false);
	});

	it('follows an engine of yours, with LaTeX’s lines only for a LaTeX one', () => {
		const typst = pandocArgs('pdf', { ...run, extra: ['--pdf-engine=/usr/bin/typst'] });
		expect(typst.filter((arg) => arg.startsWith('--pdf-engine='))).toEqual(['--pdf-engine=/usr/bin/typst']);
		expect(typst.some((arg) => arg.startsWith('--variable=header-includes'))).toBe(false);
		expect(pandocArgs('pdf', { ...run, extra: ['--pdf-engine', 'lualatex'] })).toContain('--variable=header-includes=\\raggedright');
		expect(pandocArgs('pdf', { ...run, extra: ['--pdf-engine=weasyprint'] }).some((arg) => arg.startsWith('--variable'))).toBe(false);
	});

	it('sets a PDF in Open Sans from the folder it was written to', () => {
		const args = pandocArgs('pdf', run);
		expect(args).toContain('--variable=mainfont=OpenSans');
		expect(args).toContain('--variable=mainfontoptions=Path={\\detokenize{/tmp/fonts/}}');
		expect(pandocArgs('pdf', { ...run, fonts: 'C:\\Users\\JANEDO~1\\Temp\\fonts' })).toContain('--variable=mainfontoptions=Path={\\detokenize{C:/Users/JANEDO~1/Temp/fonts/}}');
		expect(pandocArgs('docx', run).some((arg) => arg.startsWith('--variable'))).toBe(false);
	});

	it('sets a PDF left-aligned, with one space after a full stop', () => {
		const args = pandocArgs('pdf', { ...run, extra: ['-V', 'mainfont=Arial'] });
		expect(args).toEqual(expect.arrayContaining(['--variable=header-includes=\\frenchspacing', '--variable=header-includes=\\raggedright']));
		expect(args.some((arg) => arg.startsWith('--variable=header-includes=') && arg.includes('\\@makefntext[1]{\\dc@makefntext{\\raggedright#1}}'))).toBe(true);
		expect(pandocArgs('docx', run).some((arg) => arg.includes('header-includes'))).toBe(false);
	});

	it('leaves the font to you when you choose one', () => {
		const set = (extra: string[]) => pandocArgs('pdf', { ...run, extra }).includes('--variable=mainfont=OpenSans');
		for (const extra of [['-V', 'mainfont=Arial'], ['-Vmainfont=Arial'], ['--variable=mainfont:Arial'], ['--variable', 'mainfont=Arial'], ['-M', 'mainfont=Arial'], ['--metadata=mainfont=Arial']]) {
			expect(set(extra)).toBe(false);
		}
		expect(set(['-V', 'mainfontoptions=Scale=0.9'])).toBe(true);
	});

	it('sets a PDF on A4 paper, unless you choose a size', () => {
		const a4 = (extra: string[]) => pandocArgs('pdf', { ...run, extra }).includes('--variable=papersize=a4');
		expect(a4([])).toBe(true);
		for (const extra of [['-V', 'papersize=letter'], ['-Vpapersize=letter'], ['--variable=papersize:letter'], ['--variable', 'papersize=letter'], ['-M', 'papersize=letter']]) {
			expect(a4(extra)).toBe(false);
		}
	});

	it('keeps pandoc syntax out of a Markdown export', () => {
		expect(pandocArgs('md', run).find((arg) => arg.startsWith('--to='))).toMatch(/^--to=markdown\+mark-.*-raw_html-raw_attribute-header_attributes$/);
	});

	it('puts a Markdown export under its title, References too', () => {
		const args = pandocArgs('md', run);
		expect(args).toEqual(expect.arrayContaining(['--standalone', '--template=/tmp/t.md', '--shift-heading-level-by=1']));
		expect(pandocArgs('docx', run).some((arg) => arg.startsWith('--template') || arg.startsWith('--shift'))).toBe(false);
	});

	it('leaves LaTeX citations to the class: natbib, no citeproc, no style', () => {
		const args = pandocArgs('tex', { ...run, csl: '/s/apa.csl' });
		expect(args).toContain('--natbib');
		expect(args).not.toContain('--citeproc');
		expect(args.some((arg) => arg.startsWith('--csl'))).toBe(false);
	});

	it('writes biblatex commands in LaTeX when your arguments ask for them', () => {
		const args = pandocArgs('tex', { ...run, extra: ['--biblatex'] });
		expect(args).toContain('--biblatex');
		expect(args).not.toContain('--natbib');
		expect(pandocArgs('tex', { ...run, extra: ['--natbib'] }).filter((arg) => arg === '--natbib')).toHaveLength(1);
	});

	it('keeps LaTeX citation commands out of the formats citeproc renders', () => {
		for (const format of ['docx', 'pdf', 'md'] as const) {
			const args = pandocArgs(format, { ...run, extra: ['--biblatex', '--toc', '--natbib'] });
			expect(args).toContain('--toc');
			expect(args.some((arg) => arg === '--biblatex' || arg === '--natbib')).toBe(false);
		}
	});

	it('exports without a bibliography when there is none', () => {
		expect(pandocArgs('md', { ...run, bibliographies: [] }).some((arg) => arg.startsWith('--bibliography'))).toBe(false);
	});

	it('gives pandoc every bibliography, in order', () => {
		const args = pandocArgs('md', { ...run, bibliographies: ['/z/mine.bib', '/z/lab.json'] });
		expect(args.filter((arg) => arg.startsWith('--bibliography'))).toEqual(['--bibliography=/z/mine.bib', '--bibliography=/z/lab.json']);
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
			const shared = { obsidian: 'o.lua', filter: 'f.lua', afterCiteproc: 'a.lua', metadata: 'm.json', bibliographies: ['l.bib'], csl: null, resourcePath: '.', hardLineBreaks, output: 'out' };
			const post = postArgs('html', { ...shared, postReferences: 'p.lua', references: 'r.json' });
			const document = pandocArgs('docx', { ...shared, template: 't', fonts: 'f', referenceDoc: null, extra: [] });
			expect(post.slice(0, 6)).toEqual(document.slice(0, 6));
		}
	});

	it('runs the references filter after citeproc and before the paths are cleared, as Markdown only', () => {
		const run = { obsidian: 'o.lua', filter: 'f.lua', postReferences: 'p.lua', afterCiteproc: 'a.lua', metadata: 'm.json', bibliographies: ['l.bib'], csl: null, resourcePath: '.', hardLineBreaks: false, references: 'r.json', output: 'out' };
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

describe('bibliographiesIn', () => {
	it('finds one given as metadata too, in a bundle as well', () => {
		expect(bibliographiesIn(['-M', 'bibliography=/d.bib', '-Mbibliography=/e.bib', '--metadata=bibliography:/f.bib', '-M', 'lang=nl'])).toEqual(['/d.bib', '/e.bib', '/f.bib']);
		expect(bibliographiesIn(['-sM', 'bibliography=/g.bib', '-sMbibliography=/h.bib', '-sMlang=nl'])).toEqual(['/g.bib', '/h.bib']);
	});

	it('leaves out the metadata ones when a --bibliography is given, as pandoc ignores them then', () => {
		expect(bibliographiesIn(['-M', 'bibliography=/d.bib', '--bibliography=/a.bib'])).toEqual(['/a.bib']);
		expect(bibliographiesIn(['-M', 'bibliography=/d.bib'], true)).toEqual([]);
	});

	it('finds every bibliography your arguments give, however the option is written', () => {
		expect(bibliographiesIn(['--toc', '--bibliography=/a.bib', '--bibliography', '/b.bib', '--biblio=/c.json', '-M', 'x=1'])).toEqual(['/a.bib', '/b.bib', '/c.json']);
		expect(bibliographiesIn(['--toc', '--biblatex'])).toEqual([]);
	});
});
