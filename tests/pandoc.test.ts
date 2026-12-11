// The filter and the pipeline against a real pandoc, skipped where there is none.
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { TESTED_PANDOC } from '../src/core/installed';
import { bibEntries } from '../src/core/bibliography';
import { lostCitations, nearKey, readLostReport, reportIn } from '../src/core/citations';
import { citationLink, linkAt, readCitation } from '../src/core/writing';
import { checkArgs, citingArgs, readingArgs, withCitationKeys, type Reading } from '../src/core/document';
import { wikilinked } from '../src/core/links';
import { footnotes } from '../src/core/structure';
import { prepare, type Vault } from '../src/core/prepare';
import { random } from './random';
import { installedPandoc, installedVersion, pandocFor, runCheck, withFiles } from '../src/pandoc';

function installed(program = 'pandoc'): boolean {
	try {
		execFileSync(program, ['--version']);
		return true;
	} catch {
		return false;
	}
}

const dir = mkdtempSync(join(tmpdir(), 'due-credit-test-'));
const obsidian = join(process.cwd(), 'pandoc', 'obsidian.lua');
const filter = join(process.cwd(), 'pandoc', 'wikilink-citations.lua');
const afterCiteproc = join(process.cwd(), 'pandoc', 'after-citeproc.lua');
const template = join(dir, 'markdown.template');
// Due Credit's Markdown export's template: the title as a heading, then the body.
writeFileSync(template, '$if(title)$# $title$\n\n$endif$$body$\n');
const metadata = join(dir, 'metadata.json');
writeFileSync(metadata, '{}');
const bib = join(dir, 'library.bib');
writeFileSync(bib, '@article{a,\n  author = {A, Ann},\n  title = {First},\n  year = {2024}\n}\n@article{b,\n  author = {B, Bob},\n  title = {Second},\n  year = {2025}\n}\n@article{smith:2017,\n  author = {Smith, Sam},\n  title = {Colons},\n  year = {2017}\n}\n@article{jones/2019,\n  author = {Jones, Jo},\n  title = {Slashes},\n  year = {2019}\n}\n');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

// Every test here runs pandoc synchronously, which can keep vitest's worker
// from answering vitest for a long while. A turn of the event loop before each
// test lets it.
beforeEach(() => new Promise((resolve) => setImmediate(resolve)));

// The expected output is one pandoc's: citeproc formats some entries
// differently from one version to the next. A run against another pandoc says
// so here, before its differences turn up below looking like bugs. A run
// meant for another pandoc, as the monthly one against the newest
// (.forgejo/workflows/newest-pandoc.yml), sets PANDOC_OTHER_VERSION=1.
describe.skipIf(!installed() || process.env.PANDOC_OTHER_VERSION === '1')('the pandoc these tests run against', () => {
	it(`is pandoc ${TESTED_PANDOC}, the version the plugins are tested with, and CI's`, () => {
		const found = execFileSync('pandoc', ['--version'], { encoding: 'utf8' }).split('\n')[0];
		expect(found, `Run the tests in nix develop, which has pandoc ${TESTED_PANDOC}`).toBe(`pandoc ${TESTED_PANDOC}`);
	});
});

/**
 * A Markdown export's arguments, built as Due Credit builds them, or LaTeX's,
 * the language a PDF is written in: the note read as every run reads it, the
 * format, your arguments, then citeproc.
 */
function exportArgs(to: 'md' | 'latex', run: Reading & { afterCiteproc: string; csl: string | null; template: string; extra: string[]; output: string }): string[] {
	const format = to === 'md' ? ['--to=markdown+mark-bracketed_spans-fenced_divs-native_divs-native_spans-raw_html-raw_attribute-header_attributes', '--standalone', `--template=${run.template}`, '--shift-heading-level-by=1'] : ['--to=latex'];
	return [...readingArgs(run), ...format, ...run.extra, ...citingArgs(run), `--output=${run.output}`];
}

/** A plugin's metadata at its simplest: the title, or the note's name. */
const asTitle = (_frontmatter: unknown, title: string | null) => ({ title: title ?? 'note' });

/** The body of a one-paragraph note, cited and rendered to plain text. */
function cite(markdown: string): string {
	const output = join(dir, 'out.md');
	const args = exportArgs('md', { obsidian, filter, afterCiteproc, template, metadata, bibliography: bib, csl: null, hardLineBreaks: false, extra: [], resourcePath: dir, output });
	execFileSync('pandoc', [...args.filter((arg) => !arg.startsWith('--to=')), '--to=plain', '--wrap=none'], { input: markdown });
	return readFileSync(output, 'utf8').split('\n')[0] ?? '';
}

describe.skipIf(!installed())('wikilink-citations.lua', () => {
	it.each([
		['[[a]]', '(A 2024)'],
		['[[Literature/a.md]]', '(A 2024)'],
		['[[@a]]', '(A 2024)'],
		['[[Literature/@a.md#p. 12]]', '(A 2024, 12)'],
		['[[a#p. 12]]', '(A 2024, 12)'],
		['[[a#pp. 12-14]]', '(A 2024, 12–14)'],
		['[[a#ch. 3]]', '(A 2024, ch. 3)'],
		['[[a#§ 3]]', '(A 2024, sec. 3)'],
		['[[a#p. 12|label]]', '(A 2024, 12)'],
		['[[a#Claim]]', '(A 2024)'],
		['[[a#p. 12]]; [[b#p. 3]]', '(A 2024, 12; B 2025, 3)'],
		['[[a]], [[b]]', '(A 2024), (B 2025)'],
		['[[a]] and [[b]]', '(A 2024) and (B 2025)'],
		['[[My idea|this idea]] holds', 'this idea holds'],
		// A note's headings are for whoever wrote it: a link to one is words.
		['[[Other note#Section]] says', 'Other note says'],
		['[[Other note#^abc123]] says', 'Other note says'],
		['[[Other note#Section|there]] it is', 'there it is'],
		['[[#Local heading]] above', 'Local heading above'],
		// An in-text citation does not swallow the wikilink after it, and keeps a page in brackets.
		['As @a [[b]] argues', 'As A (2024) (B 2025) argues'],
		['As @a [[My idea|this idea]] argues', 'As A (2024) this idea argues'],
		['@a [[b|see b, p. 3]]', 'A (2024) (see B 2025, 3)'],
		['@a [p. 4] says', 'A (2024, 4) says'],
		// A bare @word that names no entry is a handle or a quote's, not a
		// citation: it stays as written. In brackets it is still one.
		['As @jack wrote', 'As @jack wrote'],
		['@jack [p. 4] says', '@jack [p. 4] says'],
		['@jack [[b]] says', '@jack (B 2025) says'],
		['see [@typo]', 'see (typo?)'],
		// A web link stays one, even when its last part is a key.
		['[the page](https://example.org/a) says', 'the page says'],
		['<https://example.org/a>', 'https://example.org/a'],
		// A wikilink is never a web address, even with a colon in it: a key can
		// have one, as Better BibTeX allows, and a note's name never does.
		['[[smith:2017]] says', '(Smith 2017) says'],
		['[[smith:2017|smith:2017, p. 7]]', '(Smith 2017, 7)'],
		// A key can have a slash too, which a link reads as a folder: the whole
		// path is tried as a key first.
		['[[jones/2019|jones/2019, p. 12]]', '(Jones 2019, 12)'],
		['[[jones/2019]] says', '(Jones 2019) says'],
		// Paper Trail's form, from Insert annotation, and Due Credit's Insert citation: everything around the key, in the alias.
		['[[a|a, p. 4]]', '(A 2024, 4)'],
		['[[a|see a, p. 4, emphasis added]]', '(see A 2024, 4, emphasis added)'],
		['[[a|a, p. 4]]; [[b]]', '(A 2024, 4; B 2025)'],
		// A - against the key leaves the author out, as [-@a] does.
		['[[a|-a, p. 4]]', '(2024, 4)'],
		['[[a|see -a, p. 4]]', '(see 2024, 4)'],
		['[[a|-a]]; [[b]]', '(2024; B 2025)'],
		['[[a|re-a]]', '(A 2024)'],
		// An @ against the key, the way pandoc writes it, is read the same.
		['[[a|see @a, p. 4]]', '(see A 2024, 4)'],
		['[[a|-@a, p. 4]]', '(2024, 4)'],
		['[[@a|see @a, p. 4]]', '(see A 2024, 4)'],
		['[[a|me@a]]', '(A 2024)'],
		['[[a|about a, ch. 2]]', '(about A 2024, ch. 2)'],
		['[[a#p. 12|a]]', '(A 2024, 12)'],
		['[[a#p. 12|a, p. 4]]', '(A 2024, 4)'],
		['[[a|Ann’s paper]]', '(A 2024)'],
		// Due Credit's Add page to citation on a label you wrote: the page after its first comma.
		['[[a|Marsh, p. 4]]', '(A 2024, 4)'],
		['[[a|Marsh, pp. 4, 6]]', '(A 2024, 4, 6)'],
		['[[a|Smith, Jones]]', '(A 2024)'],
		// Every abbreviation Better BibTeX writes counts as a locator.
		['[[a|a, col. 2]]', '(A 2024, col. 2)'],
		['[[a|Marsh, art. 12]]', '(A 2024, art. 12)'],
	])('%s exports as %s', (written, exported) => {
		expect(cite(written)).toBe(exported);
	});
});

// The rules `core/citations.ts` repeats from the filter, held to one table.
type Inline = { t: string; c?: unknown };
type Citation = { citationId: string; citationPrefix: Inline[]; citationSuffix: Inline[]; citationMode: { t: string } };

/** The first citation the filter alone makes of a paragraph, or null. */
/** A key map as `withCitationKeys` writes it into the metadata. */
const hexOf = (keys: Record<string, string>) => withCitationKeys({}, keys)['citation-keys'] as string;

/** A metadata file with a key map in it, for a run of the plugin's arguments. */
function keyedMetadata(name: string, keys: Record<string, string>): string {
	const file = join(dir, `${name}.json`);
	writeFileSync(file, JSON.stringify(withCitationKeys({}, keys)));
	return file;
}

function filtered(markdown: string, bibliography = bib, keys?: Record<string, string>): { key: string; prefix: string; suffix: string; mode: string } | null {
	const args = ['--from=markdown+wikilinks_title_after_pipe', `--lua-filter=${filter}`, `--bibliography=${bibliography}`, '--to=json'];
	if (keys) args.push(`--metadata=citation-keys=${hexOf(keys)}`);
	const json = JSON.parse(execFileSync('pandoc', args, { input: markdown }).toString()) as { blocks: { c: Inline[] }[] };
	const cite = json.blocks[0]?.c.find((inline) => inline.t === 'Cite');
	const first = (cite?.c as [Citation[]] | undefined)?.[0][0];
	if (!first) return null;
	const words = (inlines: Inline[]) => inlines.map((inline) => (inline.t === 'Str' ? (inline.c as string) : ' ')).join('');
	return { key: first.citationId, prefix: words(first.citationPrefix), suffix: words(first.citationSuffix), mode: first.citationMode.t };
}

describe.skipIf(!installed())('a bare @word', () => {
	it('stays a citation when the filter cannot read every key, from a bibliography that is not a .bib', () => {
		expect(filtered('As @jack wrote')).toBeNull();
		expect(filtered('As @jack wrote', join(dir, 'library.json'))?.key).toBe('jack');
	});

	it('stays a citation when it is a pandoc-crossref label, for pandoc-crossref to read', () => {
		expect(filtered('See @fig:sales')?.key).toBe('fig:sales');
		expect(filtered('See @Tbl:results')?.key).toBe('Tbl:results');
		expect(filtered('See @sec:method and @eq:one')?.key).toBe('sec:method');
		expect(filtered('As @jack:x wrote')).toBeNull();
	});

	it('goes back to its words with a .bibtex too, which is read like a .bib', () => {
		const bibtex = join(dir, 'library.bibtex');
		writeFileSync(bibtex, readFileSync(bib));
		expect(filtered('[[a]]', bibtex)?.key).toBe('a');
		expect(filtered('As @jack wrote', bibtex)).toBeNull();
	});
});

describe.skipIf(!installed())('what the filter reads', () => {
	it('takes the keys a plugin read, and then opens no bibliography itself', () => {
		const given = (markdown: string, keys: string[], bibliography = bib) => {
			const meta = withCitationKeys({}, {}, keys)['bibliography-keys'] as string;
			const args = ['--from=markdown+wikilinks_title_after_pipe', `--lua-filter=${filter}`, `--bibliography=${bibliography}`, `--metadata=bibliography-keys=${meta}`, '--to=plain'];
			return execFileSync('pandoc', args, { input: markdown, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
		};
		// b is in the file and not in the keys given, so it goes back to its words.
		expect(given('[[a]] and [[b]]', ['a'])).toBe('@a and b');
		// A file Lua couldn't open, as on Windows under a user folder like Jörg's.
		expect(given('[[a]]', ['a'], join(dir, 'Jörg', 'nowhere.bib'))).toBe('@a');
		expect(withCitationKeys({ title: 'T' }, {})).toEqual({ title: 'T' });
	});

	// An entry can have its key on the line after the brace, and pandoc can be
	// given a list of bibliographies: in pandoc 3 that list is no MetaList.
	it('reads an entry split over lines, and every bibliography given', () => {
		const split = join(dir, 'split.bib');
		writeFileSync(split, '@article{\n  split,\n  author = {Split, Sam},\n  title = {T},\n  year = {2019}\n}\n');
		expect(filtered('[[split]]', split)?.key).toBe('split');
		expect(filtered('As @split says', split)?.key).toBe('split');
		const args = ['--from=markdown+wikilinks_title_after_pipe', `--lua-filter=${filter}`, `--bibliography=${bib}`, `--bibliography=${split}`, '--to=json'];
		const json = JSON.parse(execFileSync('pandoc', args, { input: '[[a]] and [[split]]' }).toString()) as { blocks: { c: Inline[] }[] };
		const cited = (json.blocks[0]?.c ?? []).filter((inline) => inline.t === 'Cite').map((inline) => (inline.c as [Citation[]])[0][0]?.citationId);
		expect(cited).toEqual(['a', 'split']);
	});

	// A byte order mark counts only at the start of the file, the type is
	// letters and digits, and a space is an ASCII one.
	it('reads a byte order mark only at the start, an odd type not at all, and a no-break space as part of the key', () => {
		const odd = join(dir, 'odd.bib');
		writeFileSync(odd, '\uFEFF@book{first, title={F}, author={F, Fay}, year={2001}}\n\uFEFF@book{bommed, title={B}, author={B, Bo}, year={2002}}\n@my_type{under, title={U}, author={U, Ute}, year={2003}}\n@book{nb\u00A0sp, title={N}, author={N, Ned}, year={2004}}\n');
		for (const key of ['first', 'nb\u00A0sp']) expect(filtered(`[[${key}]]`, odd)?.key).toBe(key);
		for (const key of ['bommed', 'under']) expect(filtered(`[[${key}]]`, odd)).toBeNull();
	});

	it.each(['a', 'Literature/a', 'Literature/a.md', 'a#p. 12', 'a#^block', '@a', 'Literature/@a.md#Claim'])('[[%s]] cites a', (target) => {
		expect(filtered(`[[${target}]]`)?.key).toBe('a');
	});

	it('reads a key with spaces around it in the link, no-break ones too', () => {
		expect(filtered('[[ a ]]')?.key).toBe('a');
		expect(filtered('[[\u00A0a\u00A0#p. 12|a, p. 12]]')?.key).toBe('a');
	});

	it.each(['@@a', 'a.pdf', 'ab', 'a.md.md', 'Notes/b a'])('[[%s]] cites nothing', (target) => {
		expect(filtered(`[[${target}]]`)).toBeNull();
	});
});

// A link to a paper note under another name cites the key the note has, which
// the plugin reads in the vault and gives the filter (`citation-keys`).
describe.skipIf(!installed())('a link to a paper note under another name', () => {
	const keys = { 'Marsh (2024) The Quiet Archive': 'a', oldkey: 'b', '@oldkey': 'b', 'Literature/oldkey.md': 'b' };

	it('cites the note’s key', () => {
		expect(filtered('as [[Marsh (2024) The Quiet Archive]] shows', bib, keys)).toEqual({ key: 'a', prefix: '', suffix: '', mode: 'NormalCitation' });
	});

	it('follows a key Better BibTeX changed, keeping the page and the alias', () => {
		expect(filtered('[[oldkey#p. 12|label]]', bib, keys)).toEqual({ key: 'b', prefix: '', suffix: ', p. 12', mode: 'NormalCitation' });
		expect(filtered('[[oldkey|see oldkey, p. 4]]', bib, keys)).toEqual({ key: 'b', prefix: 'see', suffix: ', p. 4', mode: 'NormalCitation' });
		expect(filtered('[[Marsh (2024) The Quiet Archive|see Marsh (2024) The Quiet Archive, p. 4]]', bib, keys)).toEqual({ key: 'a', prefix: 'see', suffix: ', p. 4', mode: 'NormalCitation' });
	});

	it('keeps the author left out, and reads the target however Obsidian wrote it', () => {
		expect(filtered('[[oldkey|-oldkey, p. 4]]', bib, keys)).toEqual({ key: 'b', prefix: '', suffix: ', p. 4', mode: 'SuppressAuthor' });
		expect(filtered('[[@oldkey|@oldkey]]', bib, keys)?.key).toBe('b');
		expect(filtered('[[Literature/oldkey.md]]', bib, keys)?.key).toBe('b');
	});

	it('reads what Insert citation writes for a note in a folder', () => {
		expect(filtered(citationLink('Literature/oldkey', '', false), bib, { 'Literature/oldkey': 'b' })).toEqual({ key: 'b', prefix: '', suffix: '', mode: 'SuppressAuthor' });
		expect(filtered(citationLink('Literature/Marsh (2024) The Quiet Archive', '4', false), bib, { 'Literature/Marsh (2024) The Quiet Archive': 'a' })).toEqual({ key: 'a', prefix: '', suffix: ', p. 4', mode: 'SuppressAuthor' });
		// A key with a slash, cited by the key, which the label names by its last part.
		expect(filtered(citationLink('jones/2019', '', false))).toEqual({ key: 'jones/2019', prefix: '', suffix: '', mode: 'SuppressAuthor' });
		expect(filtered(citationLink('jones/2019', '12', false))).toEqual({ key: 'jones/2019', prefix: '', suffix: ', p. 12', mode: 'SuppressAuthor' });
	});

	it('reads the pipe a table cell escaped', () => {
		const args = ['--from=markdown+wikilinks_title_after_pipe', `--lua-filter=${filter}`, `--bibliography=${bib}`, `--metadata-file=${keyedMetadata('table-meta', keys)}`, '--citeproc', '--to=plain'];
		expect(execFileSync('pandoc', args, { input: '| [[oldkey\\|see oldkey, p. 4]] |\n|---|\n' }).toString()).toContain('(see B 2025, 4)');
	});

	it('leaves the key map out of the document', () => {
		const output = join(dir, 'keys-out.json');
		execFileSync('pandoc', ['--from=markdown+wikilinks_title_after_pipe', `--lua-filter=${filter}`, `--bibliography=${bib}`, `--metadata-file=${keyedMetadata('keys-out-meta', keys)}`, '--to=json', `--output=${output}`], { input: '[[oldkey]]' });
		expect(JSON.stringify((JSON.parse(readFileSync(output, 'utf8')) as { meta: unknown }).meta)).not.toContain('citation-keys');
	});
});


// readCitation repeats the filter's reading of a link's label, held to the filter by one table.
describe.skipIf(!installed())('readCitation', () => {
	const keys = { 'Marsh (2024) The Quiet Archive': 'a', oldkey: 'b', 'Literature/oldkey': 'b', 'Lit/': 'a' };
	it.each([
		'[[a]]',
		'[[@a]]',
		'[[Literature/a.md]]',
		'[[a#p. 12]]',
		'[[a#Claim]]',
		'[[a#p. 12|label]]',
		'[[a#p. 12|a, p. 4]]',
		'[[a|a, p. 4]]',
		'[[a|-a]]',
		'[[a|-a, p. 4]]',
		'[[a|see -a, p. 4]]',
		'[[a|see a, p. 4, emphasis added]]',
		'[[a|see @a, p. 4]]',
		'[[a|-@a, p. 4]]',
		'[[a|re-a]]',
		'[[a|me@a]]',
		'[[a|Marsh, p. 4]]',
		'[[a|Marsh, pp. 4, 6]]',
		'[[a|Smith, Jones]]',
		'[[a|about a, ch. 2]]',
		'[[jones/2019|-2019, p. 12]]',
		'[[jones/2019|jones/2019, p. 12]]',
		'[[smith:2017|smith:2017, p. 7]]',
		'[[oldkey#p. 12|label]]',
		'[[oldkey|-oldkey, p. 4]]',
		'[[Marsh (2024) The Quiet Archive|see Marsh (2024) The Quiet Archive, p. 4]]',
		'[[\u00A0Marsh (2024) The Quiet Archive\u00A0|see Marsh (2024) The Quiet Archive, p. 4]]',
		'[[Marsh (2024) The Quiet Archive\u00A0|-Marsh (2024) The Quiet Archive]]',
		'[[Literature/oldkey|-oldkey, p. 4]]',
		'[[Lit/|see Lit/]]',
		'[[a|see   also  a,  p.  4]]',
		'[[a.md|-a]]',
		'[[@a|-a]]',
		'[[a#^block|a, p. 4]]',
		'[[a|]]',
	])('reads %s as the filter does', (written) => {
		const cited = filtered(written, bib, keys);
		expect(cited).not.toBeNull();
		const link = linkAt(written, 2)!;
		const read = readCitation(link.target, link.label, cited!.key);
		expect({ prefix: read.prefix, suffix: read.suffix, mode: read.suppressed ? 'SuppressAuthor' : 'NormalCitation' }).toEqual({ prefix: cited!.prefix, suffix: cited!.suffix, mode: cited!.mode });
	});
});
// The check: a run with the reading arguments and yours, without citeproc, and the filter's report.
describe.skipIf(!installed())('the check before a run', () => {
	it('reports the links turned into words and the keys read, which lostCitations sorts', () => {
		const vault: Vault = {
			resolve: (linkpath) =>
				({ 'Marsh note': { path: 'Literature/Marsh note.md', file: '/v/Literature/Marsh note.md', frontmatter: { citekey: 'marsh2024' } }, 'My idea': { path: 'My idea.md', file: '/v/My idea.md', frontmatter: {} } })[linkpath] ?? null,
			parseYaml: () => ({}),
		};
		const prepared = prepare('[[a]], [[Marsh note]], [[new2025]], [[My idea]] and [[Situated knowledge]].\n', vault, { keyProperty: 'citekey', metadata: asTitle });
		const output = join(dir, 'checked.json');
		execFileSync('pandoc', checkArgs({ obsidian, filter, metadata: keyedMetadata('check-meta', prepared.citationKeys), bibliography: bib, hardLineBreaks: false, resourcePath: dir, extra: [], output }), { input: prepared.markdown });
		const report = readLostReport(reportIn(readFileSync(output, 'utf8')) ?? '');
		expect(report.keys).toEqual(['a', 'b', 'jones/2019', 'smith:2017']);
		expect(lostCitations(report, prepared.linkOf)).toEqual({ papers: ['marsh2024'], unresolved: ['new2025'] });
		expect(nearKey('marsh2024', report.keys)).toBeNull();
	});

	it('counts a --bibliography in your arguments', () => {
		const other = join(dir, 'other.bib');
		writeFileSync(other, '@book{other2020, author={O, Oz}, title={O}, year={2020}}\n');
		const output = join(dir, 'other.json');
		execFileSync('pandoc', checkArgs({ obsidian, filter, metadata, bibliography: bib, hardLineBreaks: false, resourcePath: dir, extra: [`--bibliography=${other}`], output }), { input: '[[other2020]]\n' });
		const report = readLostReport(reportIn(readFileSync(output, 'utf8')) ?? '');
		expect(report.keys).toContain('other2020');
		expect(report.lost).toEqual([]);
	});

	it('reads every key the picker lists, so whatever can be picked can be cited', () => {
		const output = join(dir, 'picker.json');
		execFileSync('pandoc', checkArgs({ obsidian, filter, metadata, bibliography: bib, hardLineBreaks: false, resourcePath: dir, extra: [], output }), { input: 'x\n' });
		const keys = readLostReport(reportIn(readFileSync(output, 'utf8')) ?? '').keys;
		for (const entry of bibEntries(readFileSync(bib, 'utf8'))) expect(keys).toContain(entry.key);
	});
});

// The same rules on links made up from a seed, many at once, through what a
// plugin does: `prepare` reads the vault and names each paper note's key, and
// the filter, the only place that decides what cites, cites it. One note,
// one link to a paragraph, so pandoc runs once.
describe.skipIf(!installed())('prepare and the filter, on generated links', () => {
	const r = random(20261210);
	const letters = 'abcdefghijklmnopqrstuvwxyz';
	const word = () => Array.from({ length: r.int(2, 7) }, () => letters[r.int(0, 25)]).join('');
	// A note's name: words, with what note names have, and spaces around it
	// that a link can have too, no-break ones among them.
	const name = () =>
		[
			r.pick(['', ' ', '\u00A0']),
			Array.from({ length: r.int(1, 4) }, () => r.pick([word, () => `(${word()})`, () => `${word()},`, () => `${word()}'s`, () => 'é' + word(), () => String(r.int(1900, 2030))])).join(r.pick([' ', ' - ', ' '])),
			r.pick(['', ' ', '\u00A0']),
		].join('');
	const key = () => [word(), r.pick(['', ':', '_', '-', '/']), String(r.int(1900, 2030)), r.pick(['', 'a', 'b'])].join('');

	it('cites every paper prepare names, every key, and turns the rest into words it reports', () => {
		const papers = new Map<string, string>();
		const keys = new Set<string>();
		const paragraphs: { text: string; cites: string | null; lost: boolean }[] = [];
		for (let i = 0; i < 400; i++) {
			const kind = r.pick(['paper', 'key', 'nothing'] as const);
			const page = r.pick(['', '#p. 12', '#^block', '#Claim']);
			if (kind === 'paper') {
				// Two notes can't share a name in one folder.
				let note = name();
				while (papers.has(note.trim()) || note.trim() === '') note = name();
				const cite = key();
				papers.set(note.trim(), cite);
				keys.add(cite);
				const written = r.pick([note, `Literature/${note.trim()}`, `Literature/${note.trim()}.md`]);
				const alias = r.pick(['', '|label', `|see ${note.trim()}, p. 4`]);
				paragraphs.push({ text: `[[${written}${page}${alias}]]`, cites: cite, lost: false });
			} else if (kind === 'key') {
				const cite = key();
				keys.add(cite);
				paragraphs.push({ text: `[[${r.pick([cite, '@' + cite])}${page}${r.pick(['', `|${cite}, p. 4`, '|-' + cite])}]]`, cites: cite, lost: false });
			} else {
				paragraphs.push({ text: `[[${name().trim() || word()}${page}]]`, cites: null, lost: true });
			}
		}
		// A short name drawn for a link to nothing can be a paper note's or a key
		// drawn later: then it cites, as it should.
		for (const p of paragraphs.filter((each) => each.lost)) {
			const linkpath = p.text.slice(2, -2).replace(/[#^].*$/, '').trim();
			const cite = papers.get(linkpath) ?? (keys.has(linkpath) ? linkpath : undefined);
			if (cite !== undefined) Object.assign(p, { cites: cite, lost: false });
		}
		const bibliography = join(dir, 'generated.bib');
		writeFileSync(bibliography, [...keys].map((k) => `@book{${k}, author={A, Ann}, title={T}, year={2001}}\n`).join(''));
		const vault: Vault = {
			resolve: (linkpath) => {
				const note = linkpath.replace(/^Literature\//, '').replace(/\.md$/, '');
				const cite = papers.get(note);
				return cite === undefined ? null : { path: `Literature/${note}.md`, file: `/v/Literature/${note}.md`, frontmatter: { citekey: cite } };
			},
			parseYaml: () => ({}),
		};
		const prepared = prepare(paragraphs.map((p) => p.text).join('\n\n') + '\n', vault, { keyProperty: 'citekey', metadata: asTitle });
		const output = join(dir, 'generated.json');
		execFileSync('pandoc', checkArgs({ obsidian, filter, metadata: keyedMetadata('generated-meta', prepared.citationKeys), bibliography, hardLineBreaks: false, resourcePath: dir, extra: [], output }), { input: prepared.markdown, maxBuffer: 1 << 26 });
		const blocks = (JSON.parse(readFileSync(output, 'utf8')) as { blocks: { c: Inline[] }[] }).blocks;
		expect(blocks).toHaveLength(paragraphs.length);
		const cited = blocks.map(({ c }) => {
			const cite = c.find((inline) => inline.t === 'Cite');
			return cite ? ((cite.c as [Citation[]])[0][0]?.citationId ?? null) : null;
		});
		const wrong = paragraphs.map((p, i) => ({ text: p.text, expected: p.cites, cited: cited[i] })).filter(({ expected, cited: got }) => expected !== got);
		expect(wrong.slice(0, 5)).toEqual([]);
		// Every link to nothing is in the report, by the linkpath prepare reads it as.
		const reported = new Set(readLostReport(reportIn(readFileSync(output, 'utf8')) ?? '').lost.map((entry) => entry.target));
		const missed = paragraphs.filter((p) => p.lost).map((p) => p.text.slice(2, -2).replace(/[#^].*$/, '').trim()).filter((linkpath) => !reported.has(linkpath));
		expect(missed.slice(0, 5)).toEqual([]);
	});
});

describe.skipIf(!installed())('a bibliography with a byte order mark', () => {
	it('keeps its first entry', () => {
		const marked = join(dir, 'marked.bib');
		writeFileSync(marked, '\uFEFF@article{c,\n  author = {C, Cy},\n  title = {Third},\n  year = {2023}\n}\n');
		const output = join(dir, 'marked.txt');
		const args = exportArgs('md', { obsidian, filter, afterCiteproc, template, metadata, bibliography: marked, csl: null, hardLineBreaks: false, extra: [], resourcePath: dir, output });
		execFileSync('pandoc', [...args.filter((arg) => !arg.startsWith('--to=')), '--to=plain'], { input: '[[c]]\n' });
		expect(readFileSync(output, 'utf8')).toContain('(C 2023)');
	});
});

/** A note's body, exported as Markdown with the plugin's arguments. */
function markdown(input: string): string {
	const output = join(dir, 'export.md');
	execFileSync('pandoc', exportArgs('md', { obsidian, filter, afterCiteproc, template, metadata, bibliography: bib, csl: null, hardLineBreaks: false, extra: [], resourcePath: dir, output }), { input });
	return readFileSync(output, 'utf8');
}

describe.skipIf(!installed())('obsidian.lua', () => {
	it('leaves out an image of a file that is no image, by reference too, and keeps an image', () => {
		writeFileSync(join(dir, 'secret.md'), '---\nreviewer: Ann\n---\nPrivate. %%mine%%\n');
		expect(markdown('See ![x][r] and ![y][p].\n\n[r]: secret.md\n[p]: bed.png\n')).toBe('See and ![y](bed.png).\n');
		const output = join(dir, 'packed.docx');
		const args = exportArgs('md', { obsidian, filter, afterCiteproc, template, metadata, bibliography: bib, csl: null, hardLineBreaks: false, extra: [], resourcePath: dir, output });
		execFileSync('pandoc', [...args.filter((arg) => !/^--(to|template|standalone|shift)/.test(arg)), '--to=docx'], { input: '![x][r]\n\n[r]: secret.md\n' });
		expect(readFileSync(output).includes('word/media/')).toBe(false);
	});

	it('exports a callout as a quote under its title in bold', () => {
		expect(markdown('> [!note]- My *title*\n> Body [[a]].\n')).toBe('> **My *title***\\\n> Body (A 2024).\n\nA, Ann. 2024. *First*.\n');
	});

	it('keeps math in a document, which draws it', () => {
		expect(markdown('Inline $E=mc^2$.\n\n$$\n\\int_0^1 x\\,dx\n$$\n')).toBe('Inline $E=mc^2$.\n\n$$\\int_0^1 x\\,dx$$\n');
	});

	it('drops the marker of a callout without a title, and leaves a plain quote alone', () => {
		expect(markdown('> [!tip]\n> Untitled.\n\n> A quote.\n')).toBe('> Untitled.\n\n> A quote.\n');
		expect(markdown('> [!warning] Only a title\n')).toBe('> **Only a title**\n');
	});

	it('makes an image with an italic line under it a figure, with that caption, in every format but Markdown', () => {
		const output = join(dir, 'figure.html');
		const args = exportArgs('md', { obsidian, filter, afterCiteproc, template, metadata, bibliography: bib, csl: null, hardLineBreaks: false, extra: [], resourcePath: dir, output });
		execFileSync('pandoc', [...args.filter((arg) => !arg.startsWith('--to=') && !arg.startsWith('--template=')), '--to=html'], { input: '![Wooden bed](bed.png)\n*A raised bed in March.*\n' });
		expect(readFileSync(output, 'utf8')).toContain('<figure>\n<img src="bed.png" alt="Wooden bed" />\n<figcaption>A raised bed in March.</figcaption>\n</figure>');
	});

	// Markdown has figures only in pandoc's own, and only since a pandoc newer
	// than many people have installed: an older one left the caption out
	// altogether. So a Markdown export leaves the paragraph as Obsidian shows it:
	// with strict line breaks on, as here, the caption runs on after the image.
	it('leaves the image and its caption in italics in a Markdown export as Obsidian shows them, and an image alone as it is', () => {
		expect(markdown('![Wooden bed](bed.png){width=300px}\n*A raised bed in March.*\n')).toBe('![Wooden bed](bed.png){width="300px"} *A raised bed in March.*\n');
		expect(markdown('Before.\n\n![Wooden bed](bed.png)\n\nAfter.\n')).toBe('Before.\n\n![Wooden bed](bed.png)\n\nAfter.\n');
		expect(markdown('![Wooden bed](bed.png) and *words*\n')).toBe('![Wooden bed](bed.png) and *words*\n');
	});

	it('keeps the line break before the caption in a Markdown export, as Obsidian has it with strict line breaks off', () => {
		const output = join(dir, 'caption.md');
		execFileSync('pandoc', exportArgs('md', { obsidian, filter, afterCiteproc, template, metadata, bibliography: bib, csl: null, hardLineBreaks: true, extra: [], resourcePath: dir, output }), { input: '![Wooden bed](bed.png)\n*A raised bed.*\n' });
		expect(readFileSync(output, 'utf8')).toBe('![Wooden bed](bed.png)\\\n*A raised bed.*\n');
	});

	it('reads a callout inside a callout, without the blank line pandoc wants', () => {
		expect(markdown('> [!info|wide] Outer\n> > [!quote] Inner\n> > Said.\n')).toBe('> **Outer**\n>\n> > **Inner**\\\n> > Said.\n');
	});
});

describe.skipIf(!installed())('a heading', () => {
	it('is one right after a line of text, as in Obsidian', () => {
		expect(markdown('Text right before\n## Heading\n')).toMatch(/^Text right before\n\n#+ Heading\n$/);
	});
});

describe.skipIf(!installed())('a list', () => {
	it('is one right after a line of text, as in Obsidian', () => {
		expect(markdown('Some points:\n- one\n- two\n\nSteps:\n1. first\n2. second\n')).toBe('Some points:\n\n- one\n- two\n\nSteps:\n\n1.  first\n2.  second\n');
	});
});

describe.skipIf(!installed())('a line break', () => {
	it('is kept where Obsidian shows one, in a paragraph and a list item', () => {
		const output = join(dir, 'breaks.md');
		execFileSync('pandoc', exportArgs('md', { obsidian, filter, afterCiteproc, template, metadata, bibliography: bib, csl: null, hardLineBreaks: true, extra: [], resourcePath: dir, output }), { input: 'line one\nline two\n\n- item\n  continued\n' });
		expect(readFileSync(output, 'utf8')).toBe('line one\\\nline two\n\n- item\\\n  continued\n');
	});
});

// Obsidian shows a backslash before a letter as it is, as CommonMark does.
// Read as raw TeX, `\slash` was a command and went missing from every export.
/** What a note gives the LaTeX of a PDF: the PDF's arguments, written out as LaTeX. */
function latexOf(input: string, name: string): string {
	const output = join(dir, `${name}.tex`);
	execFileSync('pandoc', exportArgs('latex', { obsidian, filter, afterCiteproc, template, metadata, bibliography: bib, csl: null, hardLineBreaks: false, extra: [], resourcePath: dir, output }), { input });
	return readFileSync(output, 'utf8');
}

describe.skipIf(!installed())('a backslash', () => {
	it('before a word or in a path exports as written', () => {
		expect(cite('Back\\slash and C:\\path\\x.')).toBe('Back\\slash and C:\\path\\x.');
		expect(latexOf('See C:\\path\\x and \\newpage here.\n', 'backslash').replace(/\s+/g, ' ')).toBe('See C:\\textbackslash path\\textbackslash x and \\textbackslash newpage here. ');
	});

	it('still reaches a PDF as a command in a raw block, which is how to write one now', () => {
		expect(latexOf('Before.\n\n`\\newpage`{=latex}\n\nAfter.\n', 'raw')).toBe('Before.\n\n\\newpage\n\nAfter.\n');
	});
});

describe.skipIf(!installed())('a highlight', () => {
	const exported = (format: 'md') => {
		const output = join(dir, `marked.${format}`);
		execFileSync('pandoc', exportArgs(format, { obsidian, filter, afterCiteproc, template, metadata, bibliography: bib, csl: null, hardLineBreaks: false, extra: [], resourcePath: dir, output }), { input: 'Some ==marked== text.\n' });
		return readFileSync(output, 'utf8');
	};

	it('stays one in Markdown', () => {
		expect(exported('md')).toBe('Some ==marked== text.\n');
	});

});

describe.skipIf(!installed())('a markdown link', () => {
	it('to a heading by its pandoc ID stays a link', () => {
		const output = join(dir, 'anchor.md');
		const args = exportArgs('md', { obsidian, filter, afterCiteproc, template, metadata, bibliography: bib, csl: null, hardLineBreaks: false, extra: [], resourcePath: dir, output });
		execFileSync('pandoc', args, { input: '# Intro {#intro}\n\n[back](#intro)\n' });
		expect(readFileSync(output, 'utf8')).toContain('[back](#intro)');
	});

	it('with a scheme stays a link, and a wikilink with a colon becomes its words', () => {
		expect(markdown('[zotero](zotero://select/items/ABC) and [[Meeting: notes]]\n')).toBe('[zotero](zotero://select/items/ABC) and Meeting: notes\n');
	});

	it('to a note cites in a paragraph, with the pipe wikilinked writes', () => {
		expect(markdown(wikilinked('As [Bob, p. 6](b.md "Bob") and [the idea](My%20idea) show.\n'))).toMatch(/^As \(B 2025, 6\) and the idea show\.\n/);
	});
});

describe.skipIf(!installed())('a table', () => {
	it('reads a citation whose pipe the cell escaped', () => {
		const output = join(dir, 'table.md');
		const args = exportArgs('md', { obsidian, filter, afterCiteproc, template, metadata, bibliography: bib, csl: null, hardLineBreaks: false, extra: [], resourcePath: dir, output });
		const table = '| x | y |\n|---|---|\n| [[a\\|a, p. 4]] | [[a#p. 5\\|a]] |\n| [[b\\|Bob, p. 6]] | [[My idea\\|this idea]] |\n';
		execFileSync('pandoc', [...args.filter((arg) => !arg.startsWith('--to=')), '--to=plain'], { input: table });
		const exported = readFileSync(output, 'utf8');
		for (const cell of ['(A 2024, 4)', '(A 2024, 5)', '(B 2025, 6)', 'this idea']) expect(exported).toContain(cell);
		expect(exported).not.toContain('\\');
	});
});

describe.skipIf(!installed())('footnotes', () => {
	// A style that cites in footnotes, as Chicago's notes and MHRA do, with only what the tests read.
	const notes = join(dir, 'notes.csl');
	writeFileSync(
		notes,
		'<?xml version="1.0" encoding="utf-8"?>\n<style xmlns="http://purl.org/net/xbiblio/csl" class="note" version="1.0">\n' +
			'  <info><title>Notes</title><id>notes</id><updated>2026-09-30T00:00:00+00:00</updated></info>\n' +
			'  <citation><layout suffix="." delimiter="; "><names variable="author"><name form="short"/></names><text variable="title" prefix=", "/><text variable="locator" prefix=", "/></layout></citation>\n' +
			'</style>\n',
	);

	/** A note with its footnotes, under a style or pandoc's author-date, as plain text. */
	const noted = (input: string, csl: string | null) => {
		const output = join(dir, 'noted.txt');
		const args = exportArgs('md', { obsidian, filter, afterCiteproc, template, metadata, bibliography: bib, csl, hardLineBreaks: false, extra: [], resourcePath: dir, output });
		execFileSync('pandoc', [...args.filter((arg) => !arg.startsWith('--to=')), '--to=plain', '--wrap=none'], { input });
		return readFileSync(output, 'utf8').trim();
	};

	it('cite in one of yours without parentheses, under a style that cites in footnotes', () => {
		expect(noted('Text.[^1]\n\n[^1]: Compare [[a|a, p. 4]]; [[b]], and [[b|see b]].\n', notes)).toBe('Text.[1]\n\n[1] Compare A, First, 4; B, Second, and see B, Second.');
		expect(noted('Text.[^1]\n\n[^1]: [[a]].\n', notes)).toBe('Text.[1]\n\n[1] A, First.');
	});

	it('are one with the footnote a citation next to them becomes, in the order written', () => {
		expect(noted('A claim [[a]].[^1]\n\n[^1]: My aside.\n', notes)).toBe('A claim.[1]\n\n[1] A, First. My aside.');
		expect(noted('A claim [[a]][^1]. Next.\n\n[^1]: My aside.\n', notes)).toBe('A claim.[1] Next.\n\n[1] A, First. My aside.');
		expect(noted('A claim [[a]][^1][^2].\n\n[^1]: One.\n\n[^2]: Two.\n', notes)).toBe('A claim.[1]\n\n[1] A, First. One. Two.');
		expect(noted('A claim.[^1][[a]]\n\n[^1]: My aside.\n', notes)).toBe('A claim.[1]\n\n[1] My aside. A, First.');
		expect(noted('A claim [[a]].[^1]\n\n[^1]: My aside.\n\n    More.\n', notes)).toBe('A claim.[1]\n\n[1] A, First. My aside.\n\nMore.');
	});

	it('stay apart when you put two together, or apart from the citation', () => {
		expect(noted('A claim.[^1][^2]\n\n[^1]: One.\n\n[^2]: Two.\n', notes)).toBe('A claim.[1][2]\n\n[1] One.\n\n[2] Two.');
		expect(noted('A claim[^1] [[a]].\n\n[^1]: Mine.\n', notes)).toBe('A claim[1].[2]\n\n[1] Mine.\n\n[2] A, First.');
	});

	it('read as CommonMark reads them, once written the way pandoc does', () => {
		const note = 'Text.[^1] More[^my note], [^X] and [^d].\n[^1]: Right below.\ncontinued.\n[^my note]: Spaced.\n\n[^x]: Lower.\n\n[^d]: First.\n\n[^d]: Second.\n';
		const plain = (from: string, input: string) => execFileSync('pandoc', [`--from=${from}`, '--to=plain', '--wrap=none'], { input, stdio: ['pipe', 'pipe', 'ignore'] }).toString();
		expect(plain('markdown', footnotes(note))).toBe(plain('commonmark+footnotes', note));
		expect(plain('markdown', footnotes(note))).toContain('[4] First.');
	});

	it('keep their citations in parentheses, apart from the text, under an author-date style', () => {
		const exported = noted('A claim [[a]].[^1]\n\n[^1]: Compare [[b]].\n', null);
		expect(exported).toMatch(/^A claim \(A 2024\)\.\[1\]\n/);
		expect(exported).toMatch(/\n\[1\] Compare \(B 2025\)\.$/);
	});
});

describe.skipIf(!installed())('a note, end to end', () => {
	it('exports without comments, titled by its H1, with sections and references under it', () => {
		const note = '---\ntitle: Old title\ntags: [private]\n---\n# On archives\n\n## Argument\n\nAs shown [[a]] and [[First paper]].%%not for you%%\n\n---\nTODO: ask supervisor\n---\n';
		// A paper note named for its title, whose key property says which paper it is.
		const vault = {
			resolve: (linkpath: string) => (linkpath === 'First paper' ? { path: 'Literature/First paper.md', file: join(dir, 'First paper.md'), frontmatter: { citekey: 'a' } } : null),
			parseYaml: () => ({ title: 'Old title', tags: ['private'] }),
		};
		// Due Credit's metadata, as far as this needs: the title, and a heading for the references.
		const { markdown: input, metadata, citationKeys: keys } = prepare(note, vault, { keyProperty: 'citekey', metadata: (_frontmatter, title) => ({ title: title ?? 'note', 'reference-section-title': 'References' }) });
		const files = { obsidian, filter, afterCiteproc, template, metadata: join(dir, 'note.json'), bibliography: bib, csl: null, hardLineBreaks: false, extra: [], resourcePath: dir, output: join(dir, 'note.md') };
		writeFileSync(files.metadata, JSON.stringify(withCitationKeys(metadata, keys)));

		execFileSync('pandoc', exportArgs('md', files), { input });
		const exported = readFileSync(files.output, 'utf8');
		// A block between `---` lines in the body is text, as Obsidian shows it, and no metadata.
		expect(exported).toMatch(/^#+ TODO: ask supervisor$/m);
		const json = execFileSync('pandoc', [...exportArgs('md', files).filter((arg) => !/^--(to|output|standalone|template|shift)/.test(arg)), '--to=json'], { input });
		const meta = (JSON.parse(json.toString()) as { meta: object }).meta;
		expect(meta).not.toHaveProperty('TODO');
		// Nor the paths citeproc needed, which the Word writer would keep as properties.
		expect(meta).not.toHaveProperty('bibliography');
		expect(meta).not.toHaveProperty('reference-section-title');
		expect(meta).toHaveProperty('title');

		expect(exported).toMatch(/^# On archives\n\n## Argument$/m);
		expect(exported).not.toContain('private');
		expect(exported).not.toContain('not for you');
		expect(exported).not.toContain(bib);
		expect(exported).toMatch(/^## References/m);
		expect(exported).toContain('As shown (A 2024) and (A 2024).');
	});
});

describe.skipIf(!installed())('the pandoc a plugin runs', () => {
	it('says which program it is and which version', async () => {
		const pandoc = await pandocFor('', dir);
		expect(pandoc.executable).toMatch(/pandoc(\.exe)?$/);
		expect(pandoc.version).toMatch(/^\d+(\.\d+)+$/);
	});
});

describe('a pandoc that does not run', () => {
	it('says it found none, for a path with nothing there', async () => {
		await expect(installedVersion(join(dir, 'no-pandoc-here'), dir, 'Settings → X')).rejects.toThrow(`Couldn't find pandoc at "${join(dir, 'no-pandoc-here')}". Check the path in Settings → X`);
	});

	it('says it should be the program, for a folder named where the program should be', async () => {
		await expect(installedVersion(dir, dir, 'Settings → X')).rejects.toThrow('it should be the pandoc program, not the folder it\'s in');
		await expect(installedPandoc(dir, dir, 'Settings → X').run(['--version'], '')).rejects.toThrow('it should be the pandoc program, not the folder it\'s in');
		await expect(installedPandoc(dir, dir, 'Settings → X').dumpArgs(['--toc'])).rejects.toThrow('it should be the pandoc program, not the folder it\'s in');
	});
});

// The check as a plugin runs it: pandoc's files written by `withFiles`, the
// filters bundled into it, and the report read back by `runCheck`.
describe.skipIf(!installed())('the check, as a plugin runs it', () => {
	const pandoc = installedPandoc('pandoc', dir);
	const vault: Vault = {
		resolve: (linkpath) => (linkpath === 'Marsh note' ? { path: 'Marsh note.md', file: '/v/Marsh note.md', frontmatter: { citekey: 'marsh2024' } } : null),
		parseYaml: () => ({}),
	};

	it('writes the files, runs the check and reads the report', async () => {
		const prepared = prepare('[[a]], [[Marsh note]] and [[new2025]].\n', vault, { keyProperty: 'citekey', metadata: asTitle });
		const report = await withFiles(prepared, {}, (files) => runCheck(pandoc, checkArgs({ ...files, bibliography: bib, hardLineBreaks: false, resourcePath: dir, extra: [], output: files.checked }), prepared.markdown, files.checked));
		expect(report.keys).toContain('a');
		expect(lostCitations(report, prepared.linkOf)).toEqual({ papers: ['marsh2024'], unresolved: ['new2025'] });
	});

	it('calls a check that wrote no report a bug', async () => {
		const prepared = prepare('[[a]].\n', vault, { keyProperty: 'citekey', metadata: asTitle });
		await expect(withFiles(prepared, {}, (files) => runCheck(pandoc, ['--to=json', `--output=${files.checked}`], prepared.markdown, files.checked))).rejects.toThrow('This is a bug.');
	});
});

describe('withFiles', () => {
	it("writes a plugin's own file next to pandoc's, under its name, and hands back its path", async () => {
		const written = await withFiles({ metadata: { title: 'T' }, citationKeys: {} }, { 'slides.lua': '-- mine\n' }, async (files) => ({
			mine: readFileSync(files['slides.lua'], 'utf8'),
			inFolder: files['slides.lua'] === join(files.folder, 'slides.lua'),
			metadata: JSON.parse(readFileSync(files.metadata, 'utf8')) as unknown,
		}));
		expect(written).toEqual({ mine: '-- mine\n', inFolder: true, metadata: { title: 'T' } });
	});

	it("refuses a name that is a path, or one of the core's own", async () => {
		for (const name of ['', '..', '../out.txt', 'sub/x.lua', 'a\\b.lua', 'metadata.json', 'wikilink-citations.lua', 'fonts', 'metadata', 'folder', 'checked']) {
			await expect(withFiles({ metadata: {}, citationKeys: {} }, { [name]: 'x' }, () => Promise.resolve())).rejects.toThrow('This is a bug.');
		}
	});
});
