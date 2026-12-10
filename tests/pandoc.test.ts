// The filter and the pipeline against a real pandoc, skipped where there is none.
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { TESTED_PANDOC } from '../src/core/installed';
import { bibEntries } from '../src/core/bibliography';
import { lostCitations, nearKey, readLostReport } from '../src/core/citations';
import { checkArgs, inputFiles, MARKDOWN_TEMPLATE, pandocArgs, postArgs, readReferences, refused, slideArgs } from '../src/core/document';
import { footnotes, wikilinked } from '../src/core/markdown';
import { prepare, type Vault } from '../src/core/prepare';
import { random } from './random';
import { installedPandoc, installedVersion, runCheck, withFiles } from '../src/pandoc';
import { slidesOf } from '../src/core/slides';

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
const fonts = join(process.cwd(), 'fonts');
writeFileSync(template, MARKDOWN_TEMPLATE);
const metadata = join(dir, 'metadata.json');
writeFileSync(metadata, '{}');
const citationKeys = join(dir, 'citation-keys.json');
writeFileSync(citationKeys, '{}');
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

describe.skipIf(!installed())('the options Due Credit refuses', () => {
	// A refused option is matched by any start of its name, the way pandoc reads
	// it. An option of pandoc's own whose whole name is such a start would be
	// turned down for nothing: pandoc's own list says there is none.
	it('include no other option pandoc has, by its whole name', () => {
		const ours = ['output', 'from', 'read', 'to', 'write', 'defaults', 'extract-media', 'log', 'help', 'version', 'print-default-template', 'print-default-data-file', 'print-highlight-style', 'list-input-formats', 'list-output-formats', 'list-extensions', 'list-highlight-languages', 'list-highlight-styles', 'dump-args', 'bash-completion'];
		const listed = [...execFileSync('pandoc', ['--help'], { encoding: 'utf8' }).matchAll(/--([a-z][a-z-]*)/g)].map((match) => match[1] ?? '');
		expect(listed.length).toBeGreaterThan(100);
		expect(listed.filter((name) => !ours.includes(name) && refused([`--${name}`]) !== null)).toEqual([]);
		const short = [...execFileSync('pandoc', ['--help'], { encoding: 'utf8' }).matchAll(/^\s+-([A-Za-z])\b/gm)].map((match) => match[1] ?? '');
		expect(short.filter((letter) => !'ofrtwdhvD'.includes(letter) && refused([`-${letter}`]) !== null)).toEqual([]);
		expect(short).toContain('M');
	});
});

/** The body of a one-paragraph note, cited and rendered to plain text. */
function cite(markdown: string): string {
	const output = join(dir, 'out.md');
	const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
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
function filtered(markdown: string, bibliography = bib, keys?: Record<string, string>): { key: string; prefix: string; suffix: string; mode: string } | null {
	const args = ['--from=markdown+wikilinks_title_after_pipe', `--lua-filter=${filter}`, `--bibliography=${bibliography}`, '--to=json'];
	if (keys) {
		const map = join(dir, 'filtered-keys.json');
		writeFileSync(map, JSON.stringify(keys));
		args.push(`--metadata=citation-keys=${map}`);
	}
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

	it('reads the pipe a table cell escaped', () => {
		const map = join(dir, 'table-keys.json');
		writeFileSync(map, JSON.stringify(keys));
		const args = ['--from=markdown+wikilinks_title_after_pipe', `--lua-filter=${filter}`, `--bibliography=${bib}`, `--metadata=citation-keys=${map}`, '--citeproc', '--to=plain'];
		expect(execFileSync('pandoc', args, { input: '| [[oldkey\\|see oldkey, p. 4]] |\n|---|\n' }).toString()).toContain('(see B 2025, 4)');
	});

	it('leaves the key map out of the document', () => {
		const output = join(dir, 'keys-out.json');
		const map = join(dir, 'keys-map.json');
		writeFileSync(map, JSON.stringify(keys));
		execFileSync('pandoc', ['--from=markdown+wikilinks_title_after_pipe', `--lua-filter=${filter}`, `--bibliography=${bib}`, `--metadata=citation-keys=${map}`, '--to=json', `--output=${output}`], { input: '[[oldkey]]' });
		expect(JSON.stringify((JSON.parse(readFileSync(output, 'utf8')) as { meta: unknown }).meta)).not.toContain('citation-keys');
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
		const prepared = prepare('[[a]], [[Marsh note]], [[new2025]], [[My idea]] and [[Situated knowledge]].\n', vault, { name: 'note', keyProperty: 'citekey', noteStyle: false });
		const lost = join(dir, 'lost.json');
		const checkKeys = join(dir, 'check-keys.json');
		writeFileSync(checkKeys, JSON.stringify(prepared.citationKeys));
		execFileSync('pandoc', checkArgs({ obsidian, filter, metadata, citationKeys: checkKeys, bibliography: bib, hardLineBreaks: false, resourcePath: dir, extra: [], lost, output: join(dir, 'checked.json') }), { input: prepared.markdown });
		const report = readLostReport(readFileSync(lost, 'utf8'));
		expect(report.keys).toEqual(['a', 'b', 'jones/2019', 'smith:2017']);
		expect(lostCitations(report, prepared.linked)).toEqual({ papers: ['marsh2024'], unresolved: ['new2025'] });
		expect(nearKey('marsh2024', report.keys)).toBeNull();
	});

	it('counts a --bibliography in your arguments', () => {
		const other = join(dir, 'other.bib');
		writeFileSync(other, '@book{other2020, author={O, Oz}, title={O}, year={2020}}\n');
		const lost = join(dir, 'other-lost.json');
		execFileSync('pandoc', checkArgs({ obsidian, filter, metadata, citationKeys, bibliography: bib, hardLineBreaks: false, resourcePath: dir, extra: [`--bibliography=${other}`], lost, output: join(dir, 'other.json') }), { input: '[[other2020]]\n' });
		const report = readLostReport(readFileSync(lost, 'utf8'));
		expect(report.keys).toContain('other2020');
		expect(report.lost).toEqual([]);
	});

	it('reads every key the picker lists, so whatever can be picked can be cited', () => {
		const lost = join(dir, 'picker-lost.json');
		execFileSync('pandoc', checkArgs({ obsidian, filter, metadata, citationKeys, bibliography: bib, hardLineBreaks: false, resourcePath: dir, extra: [], lost, output: join(dir, 'picker.json') }), { input: 'x\n' });
		const keys = readLostReport(readFileSync(lost, 'utf8')).keys;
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
		const prepared = prepare(paragraphs.map((p) => p.text).join('\n\n') + '\n', vault, { name: 'note', keyProperty: 'citekey', noteStyle: false });
		const map = join(dir, 'generated-keys.json');
		const lost = join(dir, 'generated-lost.json');
		const output = join(dir, 'generated.json');
		writeFileSync(map, JSON.stringify(prepared.citationKeys));
		execFileSync('pandoc', checkArgs({ obsidian, filter, metadata, citationKeys: map, bibliography, hardLineBreaks: false, resourcePath: dir, extra: [], lost, output }), { input: prepared.markdown, maxBuffer: 1 << 26 });
		const blocks = (JSON.parse(readFileSync(output, 'utf8')) as { blocks: { c: Inline[] }[] }).blocks;
		expect(blocks).toHaveLength(paragraphs.length);
		const cited = blocks.map(({ c }) => {
			const cite = c.find((inline) => inline.t === 'Cite');
			return cite ? ((cite.c as [Citation[]])[0][0]?.citationId ?? null) : null;
		});
		const wrong = paragraphs.map((p, i) => ({ text: p.text, expected: p.cites, cited: cited[i] })).filter(({ expected, cited: got }) => expected !== got);
		expect(wrong.slice(0, 5)).toEqual([]);
		// Every link to nothing is in the report, by the linkpath prepare reads it as.
		const reported = new Set(readLostReport(readFileSync(lost, 'utf8')).lost.map((entry) => entry.target));
		const missed = paragraphs.filter((p) => p.lost).map((p) => p.text.slice(2, -2).replace(/[#^].*$/, '').trim()).filter((linkpath) => !reported.has(linkpath));
		expect(missed.slice(0, 5)).toEqual([]);
	});
});

describe.skipIf(!installed())('a bibliography with a byte order mark', () => {
	it('keeps its first entry', () => {
		const marked = join(dir, 'marked.bib');
		writeFileSync(marked, '\uFEFF@article{c,\n  author = {C, Cy},\n  title = {Third},\n  year = {2023}\n}\n');
		const output = join(dir, 'marked.txt');
		const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: marked, csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
		execFileSync('pandoc', [...args.filter((arg) => !arg.startsWith('--to=')), '--to=plain'], { input: '[[c]]\n' });
		expect(readFileSync(output, 'utf8')).toContain('(C 2023)');
	});
});

/** A note's body, exported as Markdown with the plugin's arguments. */
function markdown(input: string): string {
	const output = join(dir, 'export.md');
	execFileSync('pandoc', pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output }), { input });
	return readFileSync(output, 'utf8');
}

describe.skipIf(!installed())('obsidian.lua', () => {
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
		const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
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
		execFileSync('pandoc', pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: true, referenceDoc: null, extra: [], resourcePath: dir, output }), { input: '![Wooden bed](bed.png)\n*A raised bed.*\n' });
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
		execFileSync('pandoc', pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: true, referenceDoc: null, extra: [], resourcePath: dir, output }), { input: 'line one\nline two\n\n- item\n  continued\n' });
		expect(readFileSync(output, 'utf8')).toBe('line one\\\nline two\n\n- item\\\n  continued\n');
	});
});

// Obsidian shows a backslash before a letter as it is, as CommonMark does.
// Read as raw TeX, `\slash` was a command and went missing from every export.
/** What a note gives the LaTeX of a PDF: the PDF's arguments, written out as LaTeX. */
function latexOf(input: string, name: string): string {
	const output = join(dir, `${name}.tex`);
	execFileSync('pandoc', pandocArgs('pdf', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output }), { input });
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
		execFileSync('pandoc', pandocArgs(format, { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output }), { input: 'Some ==marked== text.\n' });
		return readFileSync(output, 'utf8');
	};

	it('stays one in Markdown', () => {
		expect(exported('md')).toBe('Some ==marked== text.\n');
	});

});

describe.skipIf(!installed())('arguments of your own', () => {
	const dump = (args: string[]) => execFileSync('pandoc', ['--dump-args', ...args]).toString();

	it('are options and their values, which pandoc reads as no file', () => {
		expect(inputFiles(dump(['--toc', '-V', 'geometry:margin=1in', '--filter', 'x', '-N']))).toEqual([]);
	});

	it('give away a word pandoc would read in place of the note', () => {
		expect(inputFiles(dump(['--toc', 'notes.md']))).toEqual(['notes.md']);
	});
});

describe.skipIf(!installed())('a Word template', () => {
	it('is taken for a Word export', () => {
		const reference = join(dir, 'reference.docx');
		execFileSync('pandoc', ['-o', reference, '--print-default-data-file', 'reference.docx']);
		const output = join(dir, 'templated.docx');
		execFileSync('pandoc', pandocArgs('docx', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: false, referenceDoc: reference, extra: [], resourcePath: dir, output }), { input: 'As shown [[a]].\n' });
		expect(readFileSync(output).subarray(0, 2).toString()).toBe('PK');
	});
});

describe.skipIf(!installed() || !installed('typst'))('a PDF through typst', () => {
	it('comes out, citations and all, in Open Sans', () => {
		const output = join(dir, 'typst.pdf');
		execFileSync('pandoc', pandocArgs('pdf', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], pdfEngine: 'typst', resourcePath: dir, output }), { input: 'As [[a]] shows, *italic* and **bold**.\n' });
		const pdf = readFileSync(output);
		expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
		expect(pdf.toString('latin1')).toMatch(/OpenSans/);
	});
});

describe.skipIf(!installed() || !installed('xelatex'))('a PDF', () => {
	/** The fonts a PDF embeds, which it names when uncompressed. */
	const embedded = (extra: string[]) => {
		const output = join(dir, 'set.pdf');
		execFileSync('pandoc', pandocArgs('pdf', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: false, referenceDoc: null, extra: [...extra, '--pdf-engine-opt=-output-driver=xdvipdfmx -z0'], resourcePath: dir, output }), { input: 'Plain, *italic*, **bold** and ***both***.\n', stdio: ['pipe', 'pipe', 'ignore'] });
		return [...readFileSync(output, 'latin1').matchAll(/\/FontName\s*\/[A-Z]{6}\+([\w-]+)/g)].map((match) => match[1]).sort();
	};

	it('is set in the bundled Open Sans', () => {
		expect(embedded([])).toEqual(['OpenSans-Bold', 'OpenSans-BoldItalic', 'OpenSans-Italic', 'OpenSans-Regular']);
	}, 60000);

	it('is set in a font of yours instead', () => {
		expect(embedded(['-V', 'mainfont=lmroman10-regular.otf'])).toEqual(['LMRoman10-Regular']);
	}, 60000);

	// Pandoc loads footnotehyper for a table, which reads how footnotes are set.
	it('has left-aligned footnotes, in a table too, under any class', () => {
		const output = join(dir, 'footnotes.pdf');
		for (const documentclass of ['article', 'scrartcl']) {
			const args = pandocArgs('pdf', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: false, referenceDoc: null, extra: ['-V', `documentclass=${documentclass}`], resourcePath: dir, output });
			execFileSync('pandoc', args, { input: 'Text.[^1]\n\n| a | b |\n|---|---|\n| cell[^2] | x |\n\n[^1]: A note.\n\n[^2]: In a table.\n', stdio: ['pipe', 'pipe', 'ignore'] });
			expect(readFileSync(output).subarray(0, 4).toString()).toBe('%PDF');
		}
	}, 60000);
});

describe.skipIf(!installed())('a markdown link', () => {
	it('to a heading by its pandoc ID stays a link', () => {
		const output = join(dir, 'anchor.md');
		const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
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
		const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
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
		const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, citationKeys, bibliography: bib, csl, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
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
		const { markdown: input, metadata, citationKeys: keys } = prepare(note, vault, { name: 'note', keyProperty: 'citekey', noteStyle: false });
		const files = { obsidian, filter, afterCiteproc, template, fonts, metadata: join(dir, 'note.json'), citationKeys: join(dir, 'note-keys.json'), bibliography: bib, csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output: join(dir, 'note.md') };
		writeFileSync(files.metadata, JSON.stringify(metadata));
		writeFileSync(files.citationKeys, JSON.stringify(keys));

		execFileSync('pandoc', pandocArgs('md', files), { input });
		const exported = readFileSync(files.output, 'utf8');
		// A block between `---` lines in the body is text, as Obsidian shows it, and no metadata.
		expect(exported).toMatch(/^#+ TODO: ask supervisor$/m);
		const json = execFileSync('pandoc', [...pandocArgs('md', files).filter((arg) => !/^--(to|output|standalone|template|shift)/.test(arg)), '--to=json'], { input });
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

const postReferences = join(process.cwd(), 'pandoc', 'post-references.lua');

/** A note's body, as a post, with In the Open's arguments: the text, and the references apart. */
function post(format: 'markdown' | 'html', input: string): { text: string; references: string | null } {
	const output = join(dir, `post.${format}`);
	const references = join(dir, 'references.json');
	rmSync(references, { force: true });
	const withDoi = join(dir, 'doi.bib');
	writeFileSync(withDoi, '@book{a,\n  author = {A, Ann},\n  title = {First Things},\n  publisher = {Brill},\n  year = {2024},\n  doi = {10.1163/example}\n}\n@article{b,\n  author = {B, Bob},\n  title = {Second},\n  journal = {Notes},\n  year = {2025},\n  url = {https://example.org/b}\n}\n@article{c,\n  author = {C, Cy},\n  title = {Third},\n  year = {2023}\n}\n');
	const run = { obsidian, filter, postReferences, afterCiteproc, metadata, citationKeys, bibliography: withDoi, csl: null, hardLineBreaks: false, resourcePath: dir, references, output };
	execFileSync('pandoc', postArgs(format, run), { input });
	let written: string | null = null;
	try {
		written = readFileSync(references, 'utf8');
	} catch {
		written = null;
	}
	return { text: readFileSync(output, 'utf8'), references: written };
}

describe.skipIf(!installed())('a post', () => {
	const note = 'As [[a#p. 12]] and [[b]] say, not [[c]] [^1].\n\n# A section\n\n[^1]: A note.\n';

	it('as Markdown, links each citation to its entry, and takes the entries out, in order', () => {
		const { text, references } = post('markdown', note);
		expect(text).toContain('As ([A 2024, 12](#ref-a)) and ([B 2025](#ref-b)) say, not ([C 2023](#ref-c))');
		expect(text).toContain('## A section');
		expect(text).toContain('[^1]: A note.');
		expect(text).not.toContain('First Things');
		expect(readReferences(references ?? '')).toEqual([
			{ key: 'a', text: 'A, Ann. 2024. *First Things*. Brill. <https://doi.org/10.1163/example>.', url: 'https://doi.org/10.1163/example' },
			{ key: 'b', text: 'B, Bob. 2025. “Second.” *Notes*. <https://example.org/b>.', url: 'https://example.org/b' },
			{ key: 'c', text: 'C, Cy. 2023. *Third*.', url: null },
		]);
	});

	it('shows an image alone in its paragraph without its alt text as a caption, as Obsidian does', () => {
		const image = 'Before.\n\n![A raised bed](<https://bw20.nl/media/bed.png>)\n\nAfter.\n';
		expect(post('markdown', image).text).toBe('Before.\n\n![A raised bed](https://bw20.nl/media/bed.png)\n\nAfter.\n');
		const html = post('html', image).text;
		expect(html).toContain('<img src="https://bw20.nl/media/bed.png" alt="A raised bed" />');
		expect(html).not.toContain('figcaption');
	});

	it('makes an image with an italic line under it a figure: in HTML with its caption, in Markdown as the image and its caption in italics', () => {
		const figure = 'Before.\n\n![Wooden bed](<https://bw20.nl/media/bed.png>)\n*A raised bed in March.*\n\nAfter.\n';
		expect(post('markdown', figure).text).toBe('Before.\n\n![Wooden bed](https://bw20.nl/media/bed.png)\n\n*A raised bed in March.*\n\nAfter.\n');
		expect(post('html', figure).text).toContain('<figure>\n<img src="https://bw20.nl/media/bed.png" alt="Wooden bed" />\n<figcaption>A raised bed in March.</figcaption>\n</figure>');
	});

	it('shows math as written, in code, and math on its own as a code block', () => {
		const math = 'Inline $E=mc^2$, and $$x$$ in a sentence.\n\n$$\n\\int_0^1 x\\,dx\n$$\n';
		expect(post('markdown', math).text).toBe('Inline `$E=mc^2$`, and `$$x$$` in a sentence.\n\n    $$\\int_0^1 x\\,dx$$\n');
		const html = post('html', math).text;
		expect(html).toContain('<p>Inline <code>$E=mc^2$</code>, and <code>$$x$$</code> in a sentence.</p>\n<pre><code>$$\\int_0^1 x\\,dx$$</code></pre>');
	});

	it('as Markdown without citations, has none to take out', () => {
		const { text, references } = post('markdown', 'Just words.\n');
		expect(text).toBe('Just words.\n');
		expect(readReferences(references ?? '')).toEqual([]);
	});

	it('as HTML, is finished: citations as words, the reference list at the end, headed', () => {
		writeFileSync(metadata, JSON.stringify({ 'reference-section-title': 'References' }));
		try {
			const { text, references } = post('html', note);
			expect(text).toContain('As <span class="citation" data-cites="a">(A 2024, 12)</span> and');
			expect(text).not.toContain('href="#ref-a"');
			expect(text).toMatch(/<h2[^>]*>A section<\/h2>/);
			expect(text).toMatch(/<h2[^>]*>References<\/h2>/);
			expect(text).toContain('<em>First Things</em>');
			expect(references).toBeNull();
		} finally {
			writeFileSync(metadata, '{}');
		}
	});
});

const slidesFilter = join(process.cwd(), 'pandoc', 'slides.lua');

// A style that cites in footnotes, with a reference list.
const NOTE_CSL =
	'<?xml version="1.0" encoding="utf-8"?>\n<style xmlns="http://purl.org/net/xbiblio/csl" class="note" version="1.0">\n' +
	'  <info><title>Notes</title><id>slide-notes</id><updated>2026-11-04T00:00:00+00:00</updated></info>\n' +
	'  <citation><layout suffix="." delimiter="; "><names variable="author"><name form="short"/></names><text variable="title" prefix=", "/><text variable="locator" prefix=", "/></layout></citation>\n' +
	'  <bibliography><layout><names variable="author"/><text variable="title" prefix=", "/></layout></bibliography>\n' +
	'</style>\n';

/** A note as slides, with Take the Floor's arguments: each slide's HTML, and the notes apart. */
function deck(note: string, options: { bibliography?: string | null; csl?: string | null } = {}): { slides: string[]; notes: string[]; html: string } {
	const { text, notes } = slidesOf(note);
	const { markdown } = prepare(text, { resolve: () => null, parseYaml: () => ({}) }, { name: 'deck', keyProperty: 'citekey', noteStyle: false, slides: true });
	const output = join(dir, 'slides.html');
	writeFileSync(metadata, JSON.stringify({ 'reference-section-title': 'References' }));
	try {
		execFileSync('pandoc', slideArgs({ obsidian, filter, slides: slidesFilter, afterCiteproc, metadata, citationKeys, bibliography: options.bibliography === undefined ? bib : options.bibliography, csl: options.csl ?? null, hardLineBreaks: false, resourcePath: dir, output }), { input: markdown });
	} finally {
		writeFileSync(metadata, '{}');
	}
	const html = readFileSync(output, 'utf8');
	return { slides: html.split(/(?=<(?:section|div)[^>]*class="(?:[^"]*\s)?slide(?:\s[^"]*)?")/).filter((part) => part.trim() !== ''), notes, html };
}

describe.skipIf(!installed())('a note as slides', () => {
	it('makes one slide for each, its first heading included', () => {
		const { slides, notes } = deck('# Talk\n\nOne\n\n---\n\n## Two\n\nWords\n');
		expect(slides).toHaveLength(2);
		expect(notes).toHaveLength(2);
		expect(slides[0]).toMatch(/<h1[^>]*>Talk<\/h1>|Talk/);
		expect(slides[1]).toContain('Words');
	});

	it.each([
		['a list before the break', '- a\n- b\n\n---\n\nTwo', 2],
		['a break right after a list item, with a blank line', '1. a\n\n---\n\n2. b', 2],
		['a quote before the break', '> a\n\n---\n\nTwo', 2],
		['a callout before the break', '> [!note] A\n> b\n\n---\n\nTwo', 2],
		['a table before the break', '| a |\n| - |\n| b |\n\n---\n\nTwo', 2],
		['a line of text over ---, a heading', 'A title\n---\n\nStill one', 1],
		['a rule that stays a rule', 'One\n\n***\n\nStill one', 1],
		['--- in a code block', '```\n\n---\n\n```', 1],
		['--- in an unclosed code block', 'One\n\n```\n\n---\n\nStill code', 1],
		['--- in a quote', '> a\n>\n> ---\n>\n> b', 1],
		['--- in a list item', '- a\n\n  ---\n\n  b', 1],
		['a code block right before the break', '```\ncode\n```\n---\nTwo', 2],
		['a break under a heading', '# One\n---\nTwo', 2],
		['Windows line endings', 'One\r\n\r\n---\r\n\r\nTwo\r\n', 2],
		['a math block with a blank line', '$$\na\n$$\n\n---\n\nTwo', 2],
		['raw HTML before the break', '<div>a</div>\n\n---\n\nTwo', 2],
		['an empty note', '', 1],
		['a note with only breaks', '\n---\n\n---\n', 1],
		['--- in a ::: block', '::: note\n\nA\n\n---\n\nB\n\n:::', 1],
		['a break after a ::: block', '::: note\n\nA\n\n:::\n\n---\n\nB', 2],
	])('agrees with slidesOf on %s', (_, note, count) => {
		const { slides, notes } = deck(note, { bibliography: null });
		expect(notes).toHaveLength(count);
		expect(slides).toHaveLength(count);
	});

	it('never lets a note reach a slide', () => {
		const { html, notes } = deck('One %%secret [[a]]%%\n\n---\n\nTwo <!-- private -->');
		expect(notes[0]).toBe('secret [[a]]');
		expect(html).not.toContain('secret');
		expect(html).not.toContain('private');
	});

	it('puts the full reference at the foot of each slide that cites it, and nowhere else', () => {
		const { slides } = deck('Claim [[a|a, p. 12]].\n\n---\n\nNothing cited.\n\n---\n\nAgain [[a]] and [[b]], [[a]].');
		expect(slides).toHaveLength(4);
		expect(slides[0]).toContain('(A 2024, 12)');
		expect(slides[0]).toContain('slide-reference');
		expect(slides[0]).toContain('First');
		expect(slides[1]).not.toContain('slide-foot');
		expect(slides[2]).toContain('Second');
		expect(slides[2]!.match(/slide-reference/g)).toHaveLength(2);
	});

	it('closes with the reference list on a slide of its own', () => {
		const { slides } = deck('Claim [[a]].\n\n---\n\nThe end.');
		expect(slides).toHaveLength(3);
		expect(slides[1]).not.toContain('References');
		expect(slides[2]).toMatch(/class="[^"]*\bslide references"/);
		expect(slides[2]).toContain('References');
		expect(slides[2]).toContain('First');
	});

	it('has no closing slide with nothing to list', () => {
		expect(deck('No citations.').slides).toHaveLength(1);
		expect(deck('[[a]] and no bibliography.', { bibliography: null }).slides).toHaveLength(1);
	});

	it('keeps a link to a note of yours as its words', () => {
		expect(deck('See [[My idea|this idea]].').slides[0]).toContain('See this idea.');
	});

	it('puts footnotes at the foot of their slide, numbered from 1 on each', () => {
		const { slides, html } = deck('One.[^x]\n\n---\n\nTwo.[^y]\n\n[^x]: First note.\n[^y]: Second note.\n');
		expect(slides[0]).toContain('First note.');
		expect(slides[0]).toContain('<sup>1</sup>');
		expect(slides[1]).toContain('Second note.');
		expect(slides[1]).toContain('<sup>1</sup>');
		expect(html).not.toContain('footnotes');
		expect(html).not.toContain('footnote-ref');
	});

	it('finds a footnote defined on another slide', () => {
		const { slides } = deck('Later.[^x]\n\n---\n\n[^x]: Defined here.\n\nTwo\n');
		expect(slides[0]).toContain('Defined here.');
		expect(slides[1]).not.toContain('Defined here.');
	});

	it('in a style that cites in footnotes, keeps the page, and adds no second reference', () => {
		const csl = join(dir, 'note.csl');
		writeFileSync(csl, NOTE_CSL);
		const { slides } = deck('Claim [[a|a, p. 12]].', { csl });
		expect(slides[0]).toContain('slide-note');
		expect(slides[0]).toContain('12');
		expect(slides[0]).not.toContain('slide-reference');
		expect(slides[0]).toContain('<sup>1</sup>');
		expect(slides).toHaveLength(2);
	});

	it('keeps math as math', () => {
		const { html } = deck('Inline $x^2$.\n\n$$a = b$$\n');
		expect(html).toContain('<math');
		expect(html).not.toContain('<code>$');
	});

	it('leaves a web address of an image as it is', () => {
		expect(deck('![](<app://abc/My%20Fig.png?123>)').html).toContain('src="app://abc/My%20Fig.png?123"');
	});

	it('leaves math in an image description as words', () => {
		expect(deck('![$z$](a.png)').html).toContain('alt="z"');
	});

	it('leaves a rule on its slide', () => {
		expect(deck('One\n\n***\n\nStill one').html).toContain('<hr');
	});

	it('survives an unclosed code block on the last slide', () => {
		const { slides } = deck('One\n\n---\n\n```\nnever closed');
		expect(slides).toHaveLength(2);
		expect(slides[1]).toContain('never closed');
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
		const prepared = prepare('[[a]], [[Marsh note]] and [[new2025]].\n', vault, { name: 'note', keyProperty: 'citekey', noteStyle: false });
		const report = await withFiles(prepared, (files) => runCheck(pandoc, checkArgs({ ...files, bibliography: bib, hardLineBreaks: false, resourcePath: dir, extra: [], output: files.checked }), prepared.markdown, files.lost));
		expect(report.keys).toContain('a');
		expect(lostCitations(report, prepared.linked)).toEqual({ papers: ['marsh2024'], unresolved: ['new2025'] });
	});

	it('calls a check that wrote no report a bug', async () => {
		const prepared = prepare('[[a]].\n', vault, { name: 'note', keyProperty: 'citekey', noteStyle: false });
		await expect(withFiles(prepared, (files) => runCheck(pandoc, ['--to=json', `--output=${files.checked}`], prepared.markdown, files.lost))).rejects.toThrow('This is a bug.');
	});
});
