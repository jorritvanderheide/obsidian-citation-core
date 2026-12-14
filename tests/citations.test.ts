import { describe, expect, it } from 'vitest';
import { keyPropertyStatus, linkpathOf, lostCitations, lostDialog, propertiesOf, textOf, type LinkKind, nearKey, propertyKey, readLostReport } from '../src/core/citations';

describe('linkpathOf', () => {
	it('drops a heading or block reference', () => {
		expect(linkpathOf('Literature/key#p. 12')).toBe('Literature/key');
	});

	it('drops the \\ Obsidian leaves before an escaped pipe in a table cell', () => {
		expect(['key\\', 'key#p. 12\\'].map(linkpathOf)).toEqual(['key', 'key']);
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

describe('readLostReport', () => {
	it('reads what the filter writes', () => {
		expect(readLostReport('{"keys":["a","b"],"lost":[{"key":"c","target":"c"}]}')).toEqual({ lost: [{ target: 'c', key: 'c' }], keys: ['a', 'b'] });
	});

	it('reads an empty list, which pandoc writes as {}, as none', () => {
		expect(readLostReport('{"keys":["a"],"lost":{}}')).toEqual({ lost: [], keys: ['a'] });
		expect(readLostReport('{"keys":{},"lost":{}}')).toEqual({ lost: [], keys: [] });
	});

	it('calls anything else a bug, so the check never passes on it', () => {
		for (const json of ['not json', 'null', '[]', '{"lost":[]}', '{"keys":[1],"lost":[]}', '{"keys":[],"lost":[{"target":"x"}]}', '{"keys":[],"lost":[null]}']) {
			expect(() => readLostReport(json), json).toThrow('This is a bug.');
		}
	});
});

describe('lostCitations', () => {
	const vault: Record<string, LinkKind> = { 'Marsh (2024) The Quiet Archive': { kind: 'paper', key: 'marsh2024' }, 'My idea': { kind: 'note' } };
	const linked = (linkpath: string): LinkKind => vault[linkpath] ?? null;
	const lost = (...entries: [string, string][]) => ({ lost: entries.map(([target, key]) => ({ target, key })), keys: [] });

	it('lists a paper note whose key the bibliography lacks, by its key property', () => {
		expect(lostCitations(lost(['Marsh (2024) The Quiet Archive', 'marsh2024']), linked)).toEqual({ papers: ['marsh2024'], unresolved: [] });
	});

	it('lists a paper note the filter read by its name, as when the scan before pandoc missed the link', () => {
		expect(lostCitations(lost(['Marsh (2024) The Quiet Archive', 'Marsh (2024) The Quiet Archive']), linked)).toEqual({ papers: ['marsh2024'], unresolved: [] });
	});

	it('lists a link to no note whose name could be a key, each once and sorted', () => {
		expect(lostCitations(lost(['new2025', 'new2025'], ['later2026', 'later2026'], ['new2025', 'new2025']), linked)).toEqual({ papers: [], unresolved: ['later2026', 'new2025'] });
	});

	it('never lists a note of your own, a link within the note, or a note not written yet whose name has a space', () => {
		expect(lostCitations(lost(['My idea', 'My idea'], ['', 'x'], ['Situated knowledge', 'Situated knowledge']), linked)).toEqual({ papers: [], unresolved: [] });
	});
});

describe('settings that must agree with the vault', () => {
	it('says when no note has the key property, which only notes named for their key can do without', () => {
		expect(keyPropertyStatus([{ citekey: 'marsh2024' }, undefined], 'citekey')).toBeNull();
		expect(keyPropertyStatus([{ title: 'Care' }, undefined, { citekey: '  ' }], 'citekey')).toBe(
			"No note in your vault has a citekey property, so a link to a paper note only becomes a citation when the note is named for its key, and a key Better BibTeX changes isn't caught by the check for lost citations.",
		);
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

describe('lostDialog', () => {
	const keys = ['marsh2024a', 'okafor2019'];
	const exporting = { verb: 'Export', shows: 'export' };

	it('says each link once, with the key it most likely was', () => {
		expect(lostDialog({ papers: ['marsh2024'], unresolved: [] }, keys, 'library.bib', exporting)).toEqual({
			title: "A link isn't in the bibliography",
			count: 1,
			sections: [
				{
					says: "This links to a paper that library.bib doesn't have, so it'll export as plain text instead of a citation:",
					items: [[{ code: 'marsh2024' }, ' (did you mean ', { code: 'marsh2024a' }, '?)']],
					why: "Usually Better BibTeX changed the key, or its auto-export hasn't run since you added the paper.",
				},
			],
			button: 'Export anyway',
		});
	});

	it('says more than one of a kind in the plural, in the words of what the plugin makes', () => {
		const dialog = lostDialog({ papers: ['a', 'b'], unresolved: ['Heidegger', 'okafor2109'] }, keys, 'library.bib', { verb: 'Present', shows: 'show' });
		expect(dialog?.title).toBe("4 links aren't in the bibliography");
		expect(dialog?.sections.map((section) => section.says)).toEqual([
			"These link to papers that library.bib doesn't have, so they'll show as plain text instead of citations:",
			"These don't link to a note, and library.bib has no keys by their names either. They'll show as plain text:",
		]);
		expect(dialog?.sections[1]?.items).toEqual([[{ code: 'Heidegger' }], [{ code: 'okafor2109' }, ' (did you mean ', { code: 'okafor2019' }, '?)']]);
		expect(dialog?.button).toBe('Present anyway');
	});

	it('says a link to no note in the singular, and why it happens', () => {
		const dialog = lostDialog({ papers: [], unresolved: ['Heidegger'] }, keys, 'library.bib', exporting);
		expect(dialog?.sections).toEqual([
			{
				says: "This doesn't link to a note, and library.bib has no key by its name either. It'll export as plain text:",
				items: [[{ code: 'Heidegger' }]],
				why: "A paper you cited by its key before Better BibTeX's auto-export added it ends up here. So does a link to a note you haven't written yet, when its name is one word.",
			},
		]);
	});

	it('asks nothing when none are lost, or there is no bibliography', () => {
		expect(lostDialog({ papers: [], unresolved: [] }, keys, 'library.bib', exporting)).toBeNull();
		expect(lostDialog({ papers: ['marsh2024'], unresolved: [] }, [], null, exporting)).toBeNull();
	});
});

describe('propertiesOf and textOf', () => {
	it('read a note’s properties as a record, and a value as trimmed text', () => {
		expect(propertiesOf({ a: 1 })).toEqual({ a: 1 });
		expect(propertiesOf(null)).toEqual({});
		expect(propertiesOf('x')).toEqual({});
		expect(textOf(' apa ')).toBe('apa');
		expect(textOf('  ')).toBeNull();
		expect(textOf(['apa'])).toBeNull();
	});
});
