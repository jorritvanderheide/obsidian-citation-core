import { describe, expect, it } from 'vitest';
import { copyLabel, differing, sharedIn, siblingStatus } from '../src/core/siblings';

describe('sharedIn', () => {
	it('reads the shared settings a sibling has as text', () => {
		expect(sharedIn('due-credit', { bibliography: 'lib.bib', csl: 'apa', pandocPath: 7, outputFolder: '~/Out' })).toEqual({ bibliography: 'lib.bib', csl: 'apa' });
	});

	it('reads only the papers folder from Paper Trail, by its own name', () => {
		expect(sharedIn('paper-trail', { papersFolder: 'Papers', csl: 'apa' })).toEqual({ literatureFolder: 'Papers' });
	});

	it('reads nothing from what is no settings object', () => {
		expect(sharedIn('due-credit', null)).toEqual({});
		expect(sharedIn('due-credit', '{}')).toEqual({});
	});
});

describe('differing', () => {
	it('names the settings both have and say otherwise', () => {
		expect(differing({ csl: 'apa', bibliography: 'a.bib', keyProperty: 'citekey' }, { csl: 'ieee', bibliography: 'a.bib' })).toEqual(['csl']);
	});

	it('reads a bibliography line by line, and a folder without its last slash', () => {
		expect(differing({ bibliography: 'a.bib\nb.json' }, { bibliography: ' a.bib \r\n\r\nb.json\n' })).toEqual([]);
		expect(differing({ literatureFolder: 'Literature/' }, { literatureFolder: 'Literature' })).toEqual([]);
	});
});

describe('siblingStatus', () => {
	const own = { csl: 'apa', bibliography: 'a.bib' };

	it('says which sibling uses what, naming those that agree together', () => {
		const siblings = [
			{ name: 'In the Open', shared: { csl: 'ieee' } },
			{ name: 'Take the Floor', shared: { csl: 'ieee' } },
			{ name: 'Paper Trail', shared: { literatureFolder: 'Papers' } },
		];
		expect(siblingStatus('csl', own, siblings)).toBe('In the Open and Take the Floor use ieee.');
		expect(siblingStatus('bibliography', own, siblings)).toBeNull();
	});

	it('says when a sibling leaves it empty, and lists several bibliographies', () => {
		expect(siblingStatus('csl', own, [{ name: 'Due Credit', shared: { csl: '' } }])).toBe('Due Credit leaves it empty.');
		expect(siblingStatus('bibliography', own, [{ name: 'Due Credit', shared: { bibliography: 'a.bib\nlab.json' } }])).toBe('Due Credit uses a.bib, lab.json.');
	});
});

describe('copyLabel', () => {
	it('lists what the button copies', () => {
		expect(copyLabel('Due Credit', ['csl'])).toBe("Use Due Credit's citation style.");
		expect(copyLabel('Due Credit', ['bibliography', 'csl', 'pandocPath'])).toBe("Use Due Credit's bibliography, citation style and pandoc.");
	});
});
