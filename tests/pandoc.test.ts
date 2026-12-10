// The filter and the pipeline against a real pandoc, skipped where there is none.
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { BUILT_IN } from '../src/core/built-in';
import { bibKeys, cslKeys, keyOf, renameInAlias } from '../src/core/citations';
import { inputFiles, MARKDOWN_TEMPLATE, pandocArgs, postArgs, readReferences, refused, slideArgs } from '../src/core/document';
import { footnotes, wikilinked, wikilinks } from '../src/core/markdown';
import { prepare } from '../src/core/prepare';
import { slidesOf } from '../src/core/slides';
import { isLocator } from '../src/core/writing';
import { random } from './random';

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
const bib = join(dir, 'library.bib');
writeFileSync(bib, '@article{a,\n  author = {A, Ann},\n  title = {First},\n  year = {2024}\n}\n@article{b,\n  author = {B, Bob},\n  title = {Second},\n  year = {2025}\n}\n@article{smith:2017,\n  author = {Smith, Sam},\n  title = {Colons},\n  year = {2017}\n}\n@article{jones/2019,\n  author = {Jones, Jo},\n  title = {Slashes},\n  year = {2019}\n}\n');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

// Every test here runs pandoc synchronously, a second at a time on the built-in
// one, which keeps vitest's worker from answering vitest for minutes on end.
// A turn of the event loop before each test lets it.
beforeEach(() => new Promise((resolve) => setImmediate(resolve)));

// The expected output is one pandoc's: citeproc formats some entries
// differently from one version to the next. A run against another pandoc says
// so here, before its differences turn up below looking like bugs. A run
// meant for another pandoc, as the monthly one against the newest
// (.forgejo/workflows/newest-pandoc.yml), sets PANDOC_OTHER_VERSION=1.
describe.skipIf(!installed() || process.env.PANDOC_OTHER_VERSION === '1')('the pandoc these tests run against', () => {
	it(`is pandoc ${BUILT_IN.version}, the built-in pandoc's version and CI's`, () => {
		const found = execFileSync('pandoc', ['--version'], { encoding: 'utf8' }).split('\n')[0];
		expect(found, `Run the tests in nix develop, which has pandoc ${BUILT_IN.version}`).toBe(`pandoc ${BUILT_IN.version}`);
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
	const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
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
function filtered(markdown: string, bibliography = bib): { key: string; prefix: string; suffix: string; mode: string } | null {
	const args = ['--from=markdown+wikilinks_title_after_pipe', `--lua-filter=${filter}`, `--bibliography=${bibliography}`, '--to=json'];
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
		expect(filtered('As @jack wrote', join(dir, 'library.yaml'))?.key).toBe('jack');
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

describe.skipIf(!installed())('one rule, written twice', () => {
	// An entry can have its key on the line after the brace, and pandoc can be
	// given a list of bibliographies: in pandoc 3 that list is no MetaList.
	it('reads an entry split over lines, and every bibliography given, as bibKeys and pandoc do', () => {
		const split = join(dir, 'split.bib');
		writeFileSync(split, '@article{\n  split,\n  author = {Split, Sam},\n  title = {T},\n  year = {2019}\n}\n');
		expect([...bibKeys(readFileSync(split, 'utf8'))]).toEqual(['split']);
		expect(filtered('[[split]]', split)?.key).toBe('split');
		expect(filtered('As @split says', split)?.key).toBe('split');
		const args = ['--from=markdown+wikilinks_title_after_pipe', `--lua-filter=${filter}`, `--bibliography=${bib}`, `--bibliography=${split}`, '--to=json'];
		const json = JSON.parse(execFileSync('pandoc', args, { input: '[[a]] and [[split]]' }).toString()) as { blocks: { c: Inline[] }[] };
		const cited = (json.blocks[0]?.c ?? []).filter((inline) => inline.t === 'Cite').map((inline) => (inline.c as [Citation[]])[0][0]?.citationId);
		expect(cited).toEqual(['a', 'split']);
	});

	// Zotero's and Better BibTeX's CSL JSON: an array of items, each cited by
	// its id. A number for an id, an item that isn't an object and a byte
	// order mark are read alike by both halves.
	it('reads the same keys as cslKeys from a CSL JSON file, and cites from it', () => {
		const odd = join(dir, 'odd.json');
		writeFileSync(odd, '\uFEFF[{"id":"c","type":"book","title":"Third"},{"id":42,"type":"book","title":"N"},"loose",{"id":"d:2","type":"book","title":"Fourth"}]');
		const keys = cslKeys(readFileSync(odd, 'utf8'));
		expect([...keys]).toEqual(['c', 'd:2']);
		for (const key of ['c', 'd:2', '42', 'loose']) expect(filtered(`[[${key}]]`, odd)?.key === key).toBe(keys.has(key));
		expect(filtered('As @jack wrote', odd)).toBeNull();

		const json = join(dir, 'library.json');
		writeFileSync(json, '[{"id":"c","type":"book","title":"Third","author":[{"family":"C","given":"Cy"}],"issued":{"date-parts":[[2023]]}}]');
		const output = join(dir, 'both.md');
		const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib, json], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
		execFileSync('pandoc', [...args.filter((arg) => !arg.startsWith('--to=')), '--to=plain', '--wrap=none'], { input: '[[c]] and [[a]]' });
		expect(readFileSync(output, 'utf8').split('\n')[0]).toBe('(C 2023) and (A 2024)');
	});

	it('reads no keys from CSL JSON that is no list of items, as cslKeys reads none', () => {
		const object = join(dir, 'object.json');
		writeFileSync(object, '{"id":"c"}');
		expect(cslKeys(readFileSync(object, 'utf8')).size).toBe(0);
		expect(filtered('[[c]]', object)).toBeNull();
		const broken = join(dir, 'broken.json');
		writeFileSync(broken, '[{"id":"c",');
		expect(cslKeys(readFileSync(broken, 'utf8')).size).toBe(0);
		expect(filtered('[[c]]', broken)).toBeNull();
	});

	// A byte order mark counts only at the start of the file, the type is
	// letters and digits, and a space is an ASCII one.
	it('reads the same keys as bibKeys from a byte order mark, an odd type and a no-break space', () => {
		const odd = join(dir, 'odd.bib');
		writeFileSync(odd, '\uFEFF@book{first, title={F}, author={F, Fay}, year={2001}}\n\uFEFF@book{bommed, title={B}, author={B, Bo}, year={2002}}\n@my_type{under, title={U}, author={U, Ute}, year={2003}}\n@book{nb\u00A0sp, title={N}, author={N, Ned}, year={2004}}\n');
		const keys = bibKeys(readFileSync(odd, 'utf8'));
		expect([...keys]).toEqual(['first', 'nb\u00A0sp']);
		for (const key of ['first', 'bommed', 'under', 'nb\u00A0sp']) expect(filtered(`[[${key}]]`, odd)?.key === key).toBe(keys.has(key));
	});

	it.each(['a', 'Literature/a', 'Literature/a.md', 'a#p. 12', 'a#^block', '@a', 'Literature/@a.md#Claim', '@@a', 'a.pdf', 'ab', 'a.md.md', 'Notes/b a'])(
		'[[%s]] is a citation in the filter exactly when keyOf names the key',
		(target) => {
			expect(filtered(`[[${target}]]`)?.key ?? null).toBe(keyOf(target) === 'a' ? 'a' : null);
		},
	);

	it('[[smith:2017]] is a citation in the filter, as keyOf names it, a colon and all', () => {
		expect(filtered('[[smith:2017]]')?.key).toBe(keyOf('smith:2017'));
	});

	it('[[jones/2019]] is a citation in the filter, as keyOf names it given the keys', () => {
		expect(filtered('[[jones/2019]]')?.key).toBe(keyOf('jones/2019', bibKeys(readFileSync(bib, 'utf8'))));
		expect(filtered('[[Literature/a]]')?.key).toBe(keyOf('Literature/a', bibKeys(readFileSync(bib, 'utf8'))));
	});

	// Where `renameInAlias` finds the key is where `spelled` splits the alias.
	it.each(['a', 'see a, p. 4', '-a, p. 4', 'see -a', '@a', 'see @a, p. 4', '-@a', 'about a; b', 'aa a', 're-a', 'me@a', 'ab', 'a.', 'see (a)', 'Smith and Jones', 'see\u00A0a'])(
		'[[a|%s]] is read around the key where renameInAlias finds it',
		(alias) => {
			const renamed = renameInAlias(alias, 'a', 'Z');
			let at = 0;
			while (at < alias.length && alias[at] === renamed[at]) at++;
			let start = alias[at - 1] === '@' ? at - 1 : at;
			const suppressed = renamed !== alias && alias[start - 1] === '-';
			if (suppressed) start--;
			expect(filtered(`[[a|${alias}]]`)).toEqual(
				renamed === alias
					? { key: 'a', prefix: '', suffix: '', mode: 'NormalCitation' }
					: { key: 'a', prefix: alias.slice(0, start).trim(), suffix: alias.slice(at + 1).trimEnd(), mode: suppressed ? 'SuppressAuthor' : 'NormalCitation' },
			);
		},
	);
});

// The same rules on inputs made up from a seed, many at once: every link is a
// paragraph of one note, so pandoc runs once, on the built-in pandoc too.
type Found = { key: string; prefix: string; suffix: string; mode: string } | { words: string };

/** The text of some inlines, as `pandoc.utils.stringify` gives it. */
function plain(value: unknown): string {
	if (Array.isArray(value)) return value.map(plain).join('');
	if (!value || typeof value !== 'object') return '';
	const node = value as Inline;
	if (node.t === 'Str') return node.c as string;
	if (node.t === 'Space' || node.t === 'SoftBreak') return ' ';
	if (node.t === 'Cite' || node.t === 'Link') return plain((node.c as unknown[])[1]);
	return plain(node.c);
}

/** What the filter makes of each paragraph: the citation it is, or its words. */
function filteredEach(paragraphs: string[], bibliographies: string[]): Found[] {
	const args = ['--from=markdown+wikilinks_title_after_pipe', `--lua-filter=${filter}`, ...bibliographies.map((path) => `--bibliography=${path}`), '--to=json'];
	const json = JSON.parse(execFileSync('pandoc', args, { input: paragraphs.join('\n\n'), maxBuffer: 1 << 26 }).toString()) as { blocks: { c: Inline[] }[] };
	expect(json.blocks).toHaveLength(paragraphs.length);
	const found = json.blocks.map(({ c: inlines }): Found => {
		const cite = inlines.length === 1 && inlines[0]?.t === 'Cite' ? (inlines[0].c as [Citation[]])[0][0] : undefined;
		if (!cite || cite.citationMode.t === 'AuthorInText') return { words: plain(inlines) };
		const words = (list: Inline[]) => list.map((inline) => (inline.t === 'Str' ? (inline.c as string) : ' ')).join('');
		return { key: cite.citationId, prefix: words(cite.citationPrefix), suffix: words(cite.citationSuffix), mode: cite.citationMode.t };
	});
	// Made-up inputs that are all citations, or none, test half the rule.
	expect(found.filter((one) => 'key' in one).length).toBeGreaterThan(paragraphs.length / 10);
	expect(found.filter((one) => 'words' in one).length).toBeGreaterThan(paragraphs.length / 10);
	return found;
}

/** Lua's `%s`, which the filter trims by. */
const luaTrim = (text: string) => text.replace(/^[ \t\n\v\f\r]+|[ \t\n\v\f\r]+$/g, '');

/**
 * What the core's halves of the rules say the filter makes of a link: `wikilinks`
 * and `keyOf` for whether it cites and what, `renameInAlias` for where the alias
 * has the key, and `isLocator` for a page after the alias's first comma or
 * after `#`, as Add page to citation and Toggle author in citation read them.
 */
function twin(link: string, alias: string | null, keys: Set<string>): Found {
	const [found] = wikilinks(link);
	if (!found) return { words: '' };
	const key = keyOf(found.target, keys);
	if (!keys.has(key)) return { words: found.words };
	let prefix = '';
	let suffix = '';
	let mode = 'NormalCitation';
	if (alias !== null && alias !== found.target) {
		const renamed = renameInAlias(alias, key, '\u0001');
		if (renamed !== alias) {
			const at = renamed.indexOf('\u0001');
			let start = alias[at - 1] === '@' ? at - 1 : at;
			if (alias[start - 1] === '-') {
				mode = 'SuppressAuthor';
				start--;
			}
			prefix = luaTrim(alias.slice(0, start));
			suffix = alias.slice(at + key.length).replace(/[ \t\n\v\f\r]+$/, '');
		} else {
			const comma = alias.indexOf(',');
			if (comma !== -1 && isLocator(alias.slice(comma + 1))) suffix = `, ${luaTrim(alias.slice(comma + 1))}`;
		}
	}
	// Without the backslash a table row leaves before the pipe, as `linkpathOf` and the filter drop it.
	const heading = /#(.*)$/.exec(found.target.replace(/\\$/, ''))?.[1];
	if (suffix === '' && heading !== undefined && isLocator(heading)) suffix = `, ${luaTrim(heading)}`;
	// Pandoc splits a prefix and a suffix into words at a space.
	const spaced = (text: string) => text.replace(/[ \t\n\r]+/g, ' ');
	return { key, prefix: spaced(prefix), suffix: spaced(suffix), mode };
}

/** Links made up of the pieces the rules read: folders, `@`, extensions, headings, keys and pages in the alias. */
function generatedLinks(seed: number, count: number): { link: string; target: string; alias: string | null }[] {
	const { pick, chance, int } = random(seed);
	return Array.from({ length: count }, () => {
		const target =
			(chance(0.05) ? ' ' : '') +
			pick(['', '', 'Literature/', 'jones/', 'Notes/x y/']) +
			pick(['', '', '@', '@@']) +
			pick(['a', 'a', 'b', 'smith:2017', '2019', 'ab', 'A', 'c', 'a b', 'a.', 'é', 'a\u00A0b']) +
			pick(['', '', '.md', '.MD', '.pdf', '.md.md']) +
			pick(['', '', '#p. 12', '#Claim', '#^block', '#ch. 3', '#Sec#p. 4', '#§ 2', '#12', '#pp. 3-4', '#^12', '#Ch. 2', '#\u00A04']) +
			(chance(0.05) ? ' ' : '');
		if (chance(0.3)) return { link: `[[${target}]]`, target, alias: null };
		const token = () =>
			pick([
				() => pick(['a', '@a', '-a', '-@a', 'b', 'smith:2017', 'jones/2019', 'aa', 're-a', 'me@a', '(a)', 'a.']),
				() => pick(['see', 'Marsh', 'about', 'Smith and Jones', 'emphasis added', 'Ann', 'Author']),
				() => pick(['p. 4', 'pp. 4, 6', 'ch. 2', '12', '§ 3', 'Ch. 3', 'pagesé 3', 'note 5', '2024', 'col. 2', 'p.4', 'fig 3', '\u00A04']),
			]);
		let alias = token();
		for (let i = int(0, 3); i > 0; i--) alias += pick([' ', ', ', '; ', '\u00A0', ',']) + token();
		alias = luaTrim(alias.replace(/ +/g, ' '));
		return { link: `[[${target}${pick(['|', '|', '|', '\\|'])}${alias}]]`, target, alias };
	});
}

/** `.bib` files made up of entries written every way the rules read, or don't: each key starts with its file's name, so no two files share one. */
function generatedBibliographies(seed: number, count: number): { text: string; written: string[] }[] {
	const { pick, int } = random(seed);
	return Array.from({ length: count }, (_, file) => {
		const written: string[] = [];
		let text = pick(['', '', '\uFEFF', '\n']);
		for (let entry = int(1, 5); entry > 0; entry--) {
			const key = `f${file}e${entry}` + Array.from({ length: int(0, 3) }, () => pick(['x', 'Y', '7', ':', '/', '-', '_', '.', '+', '\u00A0', 'é'])).join('') + 'z';
			written.push(key);
			const space = () => pick(['', '', ' ', '\n', '\r\n', '\t', '  ']);
			text +=
				pick(['', '', '  ', '\t', '\uFEFF', 'x ']) +
				'@' +
				pick(['article', 'Book', 'my_type', 'misc2', 'comment', 'string']) +
				space() +
				pick(['{', '{', '(']) +
				space() +
				key +
				pick(['', '', ' ', '\n', '\t']) +
				pick([',', ',', ',', ' =', '}']) +
				pick(['\n  title = {T},\n', ' title={T}, year={2001}', '']) +
				'}' +
				pick(['\n', '\n', '\r\n', '\n\n', ' ']);
		}
		return { text, written };
	});
}

describe.skipIf(!installed())('one rule, written twice, on generated links', () => {
	// Where the two halves read a link apart and it's known, left out here until
	// it's settled, so the test finds only what is new. Take a line out to see
	// its cases.
	const known = (target: string, alias: string | null) =>
		// `wikilinks` trims the target, so the check cites `[[a |a]]`, and the
		// filter doesn't.
		target !== luaTrim(target) ||
		// The filter's page after `#` is after the last one, `[[a#Sec#p. 4]]`,
		// and Toggle author in citation's after the first.
		/#.*#/.test(target) ||
		// `as_locator` reads a word in ASCII letters, so `pagesé 3` starts with
		// `pages` and is a page to the filter, and to `isLocator` it's no word
		// it knows.
		/[A-Za-z]é/.test(alias ?? '') ||
		// `wikilinks` trims the words of a link that isn't a citation with
		// JavaScript's trim, which takes a no-break space too, and the filter
		// keeps it.
		/^\u00A0|\u00A0$/.test(alias ?? '');

	it('cites what keyOf names, and reads the alias around it as renameInAlias and isLocator do', () => {
		const keys = bibKeys(readFileSync(bib, 'utf8'));
		const links = generatedLinks(1, 1500);
		const found = filteredEach(
			links.map(({ link }) => link),
			[bib],
		);
		const differ = links
			.map(({ link, target, alias }, i) => ({ link, filter: found[i], core: known(target, alias) ? found[i] : twin(link, alias, keys) }))
			.filter(({ filter, core }) => JSON.stringify(filter) !== JSON.stringify(core));
		expect(differ.slice(0, 5)).toEqual([]);
	});

	it('reads the same keys as bibKeys from every .bib', () => {
		const files = generatedBibliographies(2, 40);
		const paths = files.map(({ text }, i) => {
			const path = join(dir, `generated-${i}.bib`);
			writeFileSync(path, text);
			return path;
		});
		const keys = new Set(files.flatMap(({ text }) => [...bibKeys(text)]));
		const written = files.flatMap(({ written }) => written);
		const found = filteredEach(
			written.map((key) => `[[${key}]]`),
			paths,
		);
		const differ = written.map((key, i) => ({ key, filter: 'key' in found[i]! ? found[i].key : null, core: keys.has(keyOf(key, keys)) ? keyOf(key, keys) : null })).filter(({ filter, core }) => filter !== core);
		expect(differ.slice(0, 5)).toEqual([]);
	});
});

describe.skipIf(!installed())('a bibliography with a byte order mark', () => {
	it('keeps its first entry', () => {
		const marked = join(dir, 'marked.bib');
		writeFileSync(marked, '\uFEFF@article{c,\n  author = {C, Cy},\n  title = {Third},\n  year = {2023}\n}\n');
		const output = join(dir, 'marked.txt');
		const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [marked], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
		execFileSync('pandoc', [...args.filter((arg) => !arg.startsWith('--to=')), '--to=plain'], { input: '[[c]]\n' });
		expect(readFileSync(output, 'utf8')).toContain('(C 2023)');
	});
});

/** A note's body, exported as Markdown with the plugin's arguments. */
function markdown(input: string): string {
	const output = join(dir, 'export.md');
	execFileSync('pandoc', pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output }), { input });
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
		const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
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
		execFileSync('pandoc', pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: true, referenceDoc: null, extra: [], resourcePath: dir, output }), { input: '![Wooden bed](bed.png)\n*A raised bed.*\n' });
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
		execFileSync('pandoc', pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: true, referenceDoc: null, extra: [], resourcePath: dir, output }), { input: 'line one\nline two\n\n- item\n  continued\n' });
		expect(readFileSync(output, 'utf8')).toBe('line one\\\nline two\n\n- item\\\n  continued\n');
	});
});

// Obsidian shows a backslash before a letter as it is, as CommonMark does.
// Read as raw TeX, `\slash` was a command and went missing from every export.
describe.skipIf(!installed())('a backslash', () => {
	const exported = (format: 'md' | 'tex', input: string) => {
		const output = join(dir, `backslash.${format}`);
		execFileSync('pandoc', pandocArgs(format, { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output }), { input });
		return readFileSync(output, 'utf8');
	};

	it('before a word or in a path exports as written', () => {
		expect(cite('Back\\slash and C:\\path\\x.')).toBe('Back\\slash and C:\\path\\x.');
		expect(exported('tex', 'See C:\\path\\x and \\newpage here.\n').replace(/\s+/g, ' ')).toBe('See C:\\textbackslash path\\textbackslash x and \\textbackslash newpage here. ');
	});

	it('still reaches LaTeX as a command in a raw block, which is how to write one now', () => {
		expect(exported('tex', 'Before.\n\n`\\newpage`{=latex}\n\nAfter.\n')).toBe('Before.\n\n\\newpage\n\nAfter.\n');
	});
});

describe.skipIf(!installed())('a highlight', () => {
	const exported = (format: 'md' | 'tex') => {
		const output = join(dir, `marked.${format}`);
		execFileSync('pandoc', pandocArgs(format, { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output }), { input: 'Some ==marked== text.\n' });
		return readFileSync(output, 'utf8');
	};

	it('stays one in Markdown', () => {
		expect(exported('md')).toBe('Some ==marked== text.\n');
	});

	it('is plain text in a LaTeX body, whose class need not load soul', () => {
		expect(exported('tex')).toBe('Some marked text.\n');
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
		execFileSync('pandoc', pandocArgs('docx', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: false, referenceDoc: reference, extra: [], resourcePath: dir, output }), { input: 'As shown [[a]].\n' });
		expect(readFileSync(output).subarray(0, 2).toString()).toBe('PK');
	});
});

// The built-in pandoc runs no PDF engine (`scripts/pandoc-wasm.mjs`).
describe.skipIf(!installed() || !installed('typst') || process.env.PANDOC_BUILT_IN === '1')('a PDF through typst', () => {
	it('comes out, citations and all, in Open Sans', () => {
		const output = join(dir, 'typst.pdf');
		execFileSync('pandoc', pandocArgs('pdf', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], pdfEngine: 'typst', resourcePath: dir, output }), { input: 'As [[a]] shows, *italic* and **bold**.\n' });
		const pdf = readFileSync(output);
		expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
		expect(pdf.toString('latin1')).toMatch(/OpenSans/);
	});
});

describe.skipIf(!installed() || !installed('xelatex') || process.env.PANDOC_BUILT_IN === '1')('a PDF', () => {
	/** The fonts a PDF embeds, which it names when uncompressed. */
	const embedded = (extra: string[]) => {
		const output = join(dir, 'set.pdf');
		execFileSync('pandoc', pandocArgs('pdf', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [...extra, '--pdf-engine-opt=-output-driver=xdvipdfmx -z0'], resourcePath: dir, output }), { input: 'Plain, *italic*, **bold** and ***both***.\n', stdio: ['pipe', 'pipe', 'ignore'] });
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
			const args = pandocArgs('pdf', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: false, referenceDoc: null, extra: ['-V', `documentclass=${documentclass}`], resourcePath: dir, output });
			execFileSync('pandoc', args, { input: 'Text.[^1]\n\n| a | b |\n|---|---|\n| cell[^2] | x |\n\n[^1]: A note.\n\n[^2]: In a table.\n', stdio: ['pipe', 'pipe', 'ignore'] });
			expect(readFileSync(output).subarray(0, 4).toString()).toBe('%PDF');
		}
	}, 60000);
});

describe.skipIf(!installed())('a markdown link', () => {
	it('to a heading by its pandoc ID stays a link', () => {
		const output = join(dir, 'anchor.md');
		const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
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
		const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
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
		const args = pandocArgs('md', { obsidian, filter, afterCiteproc, template, fonts, metadata, bibliographies: [bib], csl, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output });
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
		const { markdown: input, metadata } = prepare(note, vault, { name: 'note', papersFolder: 'Literature', keyProperty: 'citekey', keys: null, noteStyle: false });
		const files = { obsidian, filter, afterCiteproc, template, fonts, metadata: join(dir, 'note.json'), bibliographies: [bib], csl: null, hardLineBreaks: false, referenceDoc: null, extra: [], resourcePath: dir, output: join(dir, 'note.md') };
		writeFileSync(files.metadata, JSON.stringify(metadata));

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
	const run = { obsidian, filter, postReferences, afterCiteproc, metadata, bibliographies: [withDoi], csl: null, hardLineBreaks: false, resourcePath: dir, references, output };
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
	const { markdown } = prepare(text, { resolve: () => null, parseYaml: () => ({}) }, { name: 'deck', papersFolder: '', keyProperty: 'citekey', keys: null, noteStyle: false, slides: true });
	const output = join(dir, 'slides.html');
	writeFileSync(metadata, JSON.stringify({ 'reference-section-title': 'References' }));
	try {
		execFileSync('pandoc', slideArgs({ obsidian, filter, slides: slidesFilter, afterCiteproc, metadata, bibliographies: options.bibliography === undefined ? [bib] : options.bibliography === null ? [] : [options.bibliography], csl: options.csl ?? null, hardLineBreaks: false, resourcePath: dir, output }), { input: markdown });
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
