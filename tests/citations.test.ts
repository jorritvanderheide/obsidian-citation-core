import { describe, expect, it } from 'vitest';
import { bibKeys, bibliographyKind, cslKeys, keyOf, nearKey, keyPropertyStatus, linkpathOf, missingKeys, papersFolderStatus, propertyKey, referenceKeys, renameInAlias } from '../src/core/citations';

describe('bibKeys', () => {
	it('reads every entry type, and nothing inside a field', () => {
		const bib = '@article{marsh2024,\n  title = {@misc{nope, x}},\n}\n\n@book{ okafor2019 ,\n}\n@inproceedings(paren2020,\n';
		expect([...bibKeys(bib)]).toEqual(['marsh2024', 'okafor2019', 'paren2020']);
	});

	it('reads the first entry after a byte order mark, as the filter does', () => {
		expect([...bibKeys('\uFEFF@article{marsh2024,\n}\n')]).toEqual(['marsh2024']);
	});

	it('reads a key on the line after the brace, as pandoc does', () => {
		expect([...bibKeys('@article{\n  split,\n  title = {T},\n}\n@book{\r\n\tcrlf ,\r\n}\n')]).toEqual(['split', 'crlf']);
	});
});

describe('keyOf', () => {
	it('reads the key however Obsidian wrote the target', () => {
		expect(['key', 'Literature/key', 'Literature/key.md', 'key#p. 12', 'key#^block', '@key', 'Literature/@key.md#p. 3'].map((target) => keyOf(target))).toEqual(['key', 'key', 'key', 'key', 'key', 'key', 'key']);
	});

	it('takes the whole path when it is a key, a slash and all, and the name after the folder when not', () => {
		const keys = new Set(['jones/2019', 'a']);
		expect(keyOf('jones/2019', keys)).toBe('jones/2019');
		expect(keyOf('jones/2019.md#p. 4', keys)).toBe('jones/2019');
		expect(keyOf('Literature/a', keys)).toBe('a');
		expect(keyOf('jones/2019')).toBe('2019');
	});
});

describe('linkpathOf', () => {
	it('drops a heading or block reference', () => {
		expect(linkpathOf('Literature/key#p. 12')).toBe('Literature/key');
	});

	it('drops the \\ Obsidian leaves before an escaped pipe in a table cell', () => {
		expect(['key\\', 'key#p. 12\\'].map(linkpathOf)).toEqual(['key', 'key']);
		expect(keyOf('Literature/@key.md\\')).toBe('key');
	});
});

describe('propertyKey', () => {
	it('reads a non-empty string, trimmed', () => {
		expect(propertyKey({ citekey: ' marsh2024 ' }, 'citekey')).toBe('marsh2024');
	});

	it('finds none in a missing, empty or non-string property', () => {
		expect([undefined, null, {}, { citekey: ' ' }, { citekey: 3 }].map((frontmatter) => propertyKey(frontmatter, 'citekey'))).toEqual([null, null, null, null, null]);
	});
});

describe('renameInAlias', () => {
	it('swaps the key the alias repeats as a word', () => {
		expect(renameInAlias('see old, p. 4', 'old', 'new')).toBe('see new, p. 4');
		expect(renameInAlias('old', 'old', 'new')).toBe('new');
	});

	it('keeps a - that leaves the author out with the new key', () => {
		expect(renameInAlias('-old, p. 4', 'old', 'new')).toBe('-new, p. 4');
		expect(renameInAlias('see -old', 'old', 'new')).toBe('see -new');
		expect(renameInAlias('re-old', 'old', 'new')).toBe('re-old');
	});

	it('keeps an @ against the key', () => {
		expect(renameInAlias('see @old, p. 4', 'old', 'new')).toBe('see @new, p. 4');
		expect(renameInAlias('-@old', 'old', 'new')).toBe('-@new');
		expect(renameInAlias('me@old', 'old', 'new')).toBe('me@old');
	});

	it('leaves the alias alone for an empty key, rather than finding it everywhere', () => {
		expect(renameInAlias('the summary', '', 'new')).toBe('the summary');
	});

	it('takes a non-breaking space for part of a word, as the filter does', () => {
		expect(renameInAlias('see\u00A0old', 'old', 'new')).toBe('see\u00A0old');
	});

	it('leaves the key inside another word alone', () => {
		expect(renameInAlias('bold old; x', 'old', 'new')).toBe('bold new; x');
		expect(renameInAlias('oldest', 'old', 'new')).toBe('oldest');
	});
});

describe('missingKeys', () => {
	// Papers by their key, one of them in a note named for its title.
	const papers: Record<string, string> = { marsh2024: 'marsh2024', lindqvist2025: 'lindqvist2025', 'Lindqvist (2025) Small Hours': 'lindqvist2025' };
	const keyFor = (target: string) => papers[linkpathOf(target)] ?? null;

	it('lists each paper the bibliography lacks, once and sorted', () => {
		const targets = ['marsh2024', 'lindqvist2025#p. 3', 'Lindqvist (2025) Small Hours', 'Notes/My idea'];
		expect(missingKeys(targets, keyFor, new Set(['marsh2024']))).toEqual(['lindqvist2025']);
	});

	it('ignores links to anything that is not a paper', () => {
		expect(missingKeys(['Notes/My idea'], keyFor, new Set())).toEqual([]);
	});
});

describe('settings that must agree with the vault', () => {
	it('says when no note has the key property, which only notes named for their key can do without', () => {
		expect(keyPropertyStatus([{ citekey: 'marsh2024' }, undefined], 'citekey')).toBeNull();
		expect(keyPropertyStatus([{ title: 'Care' }, undefined, { citekey: '  ' }], 'citekey')).toBe(
			'No note in your vault has a citekey property, so a link to a paper note only becomes a citation when the note is named for its key.',
		);
	});

	it('says when there are no notes in the papers folder', () => {
		expect(papersFolderStatus(['Literature/marsh2024.md', 'Daily/x.md'], 'Literature')).toBeNull();
		expect(papersFolderStatus(['Literature/marsh2024.md'], 'Literature/')).toBeNull();
		expect(papersFolderStatus(['Literatures/marsh2024.md', 'Daily/x.md'], 'Literature')).toBe("There are no notes in Literature. Check the folder's name.");
	});
});

describe('bibKeys, line by line as the filter reads it', () => {
	// The filter splits a .bib at \n alone, so a file with old Mac line endings
	// is one line to it. The check reads it the same way.
	it('takes only \\n for a line break', () => {
		expect([...bibKeys('@article{x,\r@book{y,\r')]).toEqual(['x']);
	});

	it('takes a byte order mark only at the start, a type of letters and digits, and only ASCII spaces', () => {
		expect([...bibKeys('\uFEFF@article{a,\n\uFEFF@article{b,\n@my_type{c,\n@article{d\u00A0e,\n@article\u00A0{f,\n')]).toEqual(['a', 'd\u00A0e']);
	});
});

describe('bibliographyKind', () => {
	it('tells BibTeX from CSL JSON by the extension, whatever its case', () => {
		expect(bibliographyKind('/z/library.bib')).toBe('bib');
		expect(bibliographyKind('lib.BIBTEX')).toBe('bib');
		expect(bibliographyKind('lib.json')).toBe('json');
		expect(bibliographyKind('lib.yaml')).toBeNull();
		expect(bibliographyKind('library')).toBeNull();
	});
});

describe('cslKeys', () => {
	it('reads each item’s id when it is a string, past a byte order mark', () => {
		expect([...cslKeys('\uFEFF[{"id":"a"},{"id":2},"x",null,{"id":"b"}]')]).toEqual(['a', 'b']);
	});

	it('reads none from an object or broken JSON', () => {
		expect(cslKeys('{"id":"a"}').size).toBe(0);
		expect(cslKeys('[{"id":').size).toBe(0);
	});
});

describe('referenceKeys', () => {
	it('reads a file by its kind', () => {
		expect([...referenceKeys('a.bib', '@book{a, title={A}}')]).toEqual(['a']);
		expect([...referenceKeys('a.json', '[{"id":"b"}]')]).toEqual(['b']);
		expect(referenceKeys('a.yaml', '- id: c').size).toBe(0);
	});
});

describe('nearKey', () => {
	const keys = ['marsh2024a', 'marsh2023', 'okafor2019', 'Lee2020'];

	it('finds the key a changed one most likely was', () => {
		expect(nearKey('marsh2024', keys)).toBe('marsh2024a');
		expect(nearKey('okafor2109', keys)).toBe('okafor2019');
		expect(nearKey('lee2020', keys)).toBe('Lee2020');
	});

	it('finds none more than two edits away', () => {
		expect(nearKey('smith2001', keys)).toBeNull();
		expect(nearKey('mar', keys)).toBeNull();
	});

	it('picks the first in order of two as near, whatever the order given', () => {
		expect(nearKey('ab', ['ac', 'aa'])).toBe('aa');
		expect(nearKey('ab', ['aa', 'ac'])).toBe('aa');
	});
});
