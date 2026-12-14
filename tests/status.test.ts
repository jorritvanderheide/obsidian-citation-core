import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { bibliographyStatus, keyPropertyStatus, pandocStatus, styleStatus } from '../src/core/status';

describe('pandocStatus', () => {
	it('says which pandoc runs, its version, and what to know about it', () => {
		expect(pandocStatus({ executable: '/usr/bin/pandoc', version: '3.13' })).toBe(' Found pandoc 3.13 at /usr/bin/pandoc.');
		expect(pandocStatus({ executable: 'pandoc', version: '' })).toBe(' Found pandoc at pandoc.');
		expect(pandocStatus({ executable: 'pandoc', version: '3.2', notice: 'Update it.' })).toBe(' Found pandoc 3.2 at pandoc. ⚠ Update it.');
	});

	it("says what's wrong in the words it was given", () => {
		expect(pandocStatus({ error: new Error("There's no pandoc.") })).toBe(" ⚠ There's no pandoc.");
	});
});

describe('bibliographyStatus', () => {
	const bib = '@article{marsh2024, title = {Care}}\n@book{okafor2019, title = {Soil}}\n';
	const there = () => true;
	const reads = (text: string) => () => Promise.resolve(text);

	it('says how many works it holds, or that it holds none yet', async () => {
		expect(await bibliographyStatus('/z/library.bib', 'Due Credit', 'export', there, reads(bib))).toBe(' Found 2 works in it.');
		expect(await bibliographyStatus('/z/library.bib', 'Due Credit', 'export', there, reads(bib.split('\n')[0] ?? ''))).toBe(' Found 1 work in it.');
		expect(await bibliographyStatus('/z/library.bib', 'Due Credit', 'export', there, reads(''))).toBe(" ⚠ There's nothing to cite in /z/library.bib yet.");
	});

	it("says it isn't a .bib, isn't there, or couldn't be read, and reads only a .bib that's there", async () => {
		const unread = () => Promise.reject(new Error('EACCES'));
		expect(await bibliographyStatus('/z/library.json', 'Take the Floor', 'present', there, unread)).toBe(
			" ⚠ Take the Floor reads a .bib file, and library.json isn't one, so no link would become a citation. Point it at Better BibTeX's .bib export.",
		);
		expect(await bibliographyStatus('/z/library.bib', 'In the Open', 'publish', () => false, unread)).toBe(
			" ⚠ There's no bibliography at /z/library.bib. Point the Bibliography setting at your Better BibTeX export, or clear it to publish without citations.",
		);
		expect(await bibliographyStatus('/z/library.bib', 'In the Open', 'publish', there, unread)).toBe(" ⚠ In the Open couldn't read /z/library.bib. Check that you can open it.");
	});
});

describe('styleStatus', () => {
	const home = join('/', 'home', 'ann');
	const vault = join(home, 'Vault');

	it("says plainly that Zotero has no styles, when the setting names none", () => {
		expect(styleStatus('', vault, home, false, () => false)).toBe(
			` Zotero's styles folder, ${join(home, 'Zotero', 'styles')}, has no styles. Install a style in Zotero, or choose Another .csl file… to pick one.`,
		);
		expect(styleStatus('', vault, home, true, () => false)).toBe('');
	});

	it("says when the style it names isn't there, by name or by path from the vault", () => {
		expect(styleStatus('apa', vault, home, true, () => true)).toBe('');
		expect(styleStatus('apa', vault, home, false, () => false)).toBe(` ⚠ There's no citation style at ${join(home, 'Zotero', 'styles', 'apa.csl')}.`);
		expect(styleStatus('Styles/journal.csl', vault, home, true, () => false)).toBe(` ⚠ There's no citation style at ${join(vault, 'Styles', 'journal.csl')}.`);
	});
});

describe('keyPropertyStatus', () => {
	it('says when no note has the key property, which only notes named for their key can do without', () => {
		expect(keyPropertyStatus([{ citekey: 'marsh2024' }, undefined], 'citekey')).toBe('');
		expect(keyPropertyStatus([{ title: 'Care' }, undefined, { citekey: '  ' }], 'citekey')).toBe(
			" No note in your vault has a citekey property, so a link to a paper note only becomes a citation when the note is named for its key, and a key Better BibTeX changes isn't caught by the check for lost citations.",
		);
	});

	it('says nothing when the setting is empty', () => {
		expect(keyPropertyStatus([{ title: 'Care' }], '')).toBe('');
	});
});
