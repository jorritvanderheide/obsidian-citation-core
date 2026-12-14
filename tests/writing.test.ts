import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { citationLink, citeQuery, isLocator, LOCATOR_TERMS, linkAt, linkName, toggleAuthor, typedLocator, withPage } from '../src/core/writing';

describe('LOCATOR_TERMS', () => {
	it('is the filter’s list, word for word', () => {
		const lua = readFileSync(new URL('../pandoc/wikilink-citations.lua', import.meta.url), 'utf8');
		const list = /for term in \(\[\[([\s\S]*?)\]\]\):gmatch/.exec(lua)?.[1] ?? '';
		expect(new Set(list.split(/\s+/).filter(Boolean))).toEqual(LOCATOR_TERMS);
	});
});

describe('isLocator', () => {
	it('reads a number, §, or a locator word', () => {
		expect(isLocator(' 12')).toBe(true);
		expect(isLocator('§ 2')).toBe(true);
		expect(isLocator('Ch. 3')).toBe(true);
		expect(isLocator('emphasis added')).toBe(false);
	});

	it('trims only the spaces the filter trims', () => {
		expect(isLocator(' 4\n')).toBe(true);
		expect(isLocator('\u00A04')).toBe(false);
	});
});

describe('typedLocator', () => {
	it('reads a bare number as a page', () => {
		expect(typedLocator('4')).toBe('p. 4');
		expect(typedLocator(' 12-14 ')).toBe('p. 12-14');
	});

	it('keeps anything else as typed', () => {
		expect(typedLocator('ch. 3')).toBe('ch. 3');
		expect(typedLocator('§ 2')).toBe('§ 2');
		expect(typedLocator('pp. 4, 6')).toBe('pp. 4, 6');
	});
});

describe('citationLink', () => {
	it('links the work, with the page in the label when there is one', () => {
		expect(citationLink('okafor2025')).toBe('[[okafor2025]]');
		expect(citationLink('okafor2025', '4')).toBe('[[okafor2025|okafor2025, p. 4]]');
		expect(citationLink('Okafor on authenticity', 'ch. 3')).toBe('[[Okafor on authenticity|Okafor on authenticity, ch. 3]]');
	});

	it('names the note in the label without its folder, as the filter reads it', () => {
		expect(citationLink('Literature/okafor2025', '', false)).toBe('[[Literature/okafor2025|-okafor2025]]');
		expect(citationLink('Literature/okafor2025', '4')).toBe('[[Literature/okafor2025|okafor2025, p. 4]]');
		expect(citationLink('Literature/okafor2025')).toBe('[[Literature/okafor2025]]');
	});

	it('leaves the author out with a - against the name', () => {
		expect(citationLink('okafor2025', '', false)).toBe('[[okafor2025|-okafor2025]]');
		expect(citationLink('okafor2025', '4', false)).toBe('[[okafor2025|-okafor2025, p. 4]]');
	});
});

describe('linkAt', () => {
	const line = 'as argued in [[okafor]] and [[marsh|Marsh]].';

	it('finds the link the cursor is inside', () => {
		expect(linkAt(line, 17)).toEqual({ from: 13, to: 23, target: 'okafor', label: null });
	});

	it('finds the link the cursor has just passed, where [[ leaves it', () => {
		expect(linkAt(line, 23)?.target).toBe('okafor');
	});

	it('reads the label', () => {
		expect(linkAt(line, 35)).toMatchObject({ target: 'marsh', label: 'Marsh' });
	});

	it('finds nothing away from a link', () => {
		expect(linkAt(line, 5)).toBeNull();
	});

	it('leaves an embed alone', () => {
		expect(linkAt('![[figure.png]]', 5)).toBeNull();
	});
});

describe('linkName', () => {
	it('is the target without its folder or heading', () => {
		expect(linkName(linkAt('[[Literature/a#Claim]]', 2)!)).toBe('a');
	});

	it('leaves out .md, which a link typed by hand can have', () => {
		expect(linkName(linkAt('[[Literature/a.md]]', 2)!)).toBe('a');
	});
});

describe('withPage', () => {
	const at = (text: string) => linkAt(text, 2)!;

	it('names the link by its key', () => {
		expect(withPage(at('[[a]]'), '4')).toBe('[[a|a, p. 4]]');
	});

	it('replaces a page rather than adding a second', () => {
		expect(withPage(at('[[a|a, p. 3]]'), '4')).toBe('[[a|a, p. 4]]');
	});

	it('keeps a label of your own', () => {
		expect(withPage(at('[[a|Marsh]]'), 'ch. 3')).toBe('[[a|Marsh, ch. 3]]');
		expect(withPage(at('[[a|Marsh, p. 3]]'), '4')).toBe('[[a|Marsh, p. 4]]');
		expect(withPage(at('[[a|Marsh, pp. 3, 6]]'), '4')).toBe('[[a|Marsh, p. 4]]');
	});

	it('keeps what surrounds the name in a label that repeats it', () => {
		expect(withPage(at('[[a|see a]]'), '4')).toBe('[[a|see a, p. 4]]');
		expect(withPage(at('[[a|see a, p. 3, emphasis added]]'), '4')).toBe('[[a|see a, p. 4, emphasis added]]');
		expect(withPage(at('[[a|a, pp. 3, 6, emphasis added]]'), '4')).toBe('[[a|a, p. 4, emphasis added]]');
		expect(withPage(at('[[a|a emphasis added]]'), '4')).toBe('[[a|a, p. 4 emphasis added]]');
	});

	it('keeps a citation that leaves the author out as it is, around its new page', () => {
		expect(withPage(at('[[a|-a]]'), '4')).toBe('[[a|-a, p. 4]]');
		expect(withPage(at('[[a|see -a, p. 3, emphasis added]]'), '4')).toBe('[[a|see -a, p. 4, emphasis added]]');
	});

	it('does not take a word that only starts with the name for it', () => {
		expect(withPage(at('[[a|about]]'), '4')).toBe('[[a|about, p. 4]]');
	});

	it('drops a heading, because a page is not a section', () => {
		expect(withPage(at('[[a#Claim]]'), '4')).toBe('[[a|a, p. 4]]');
	});

	it('keeps a folder in the target but not in the label', () => {
		expect(withPage(at('[[Literature/a]]'), '4')).toBe('[[Literature/a|a, p. 4]]');
	});
});

describe('toggleAuthor', () => {
	const toggled = (text: string) => toggleAuthor(linkAt(text, 2)!);

	it('leaves the author out, and names them again', () => {
		expect(toggled('[[a]]')).toBe('[[a|-a]]');
		expect(toggled('[[a|-a]]')).toBe('[[a]]');
	});

	// The filter reads `-a` against the key; `-a.md` it doesn't.
	it('names a link written with .md by its key', () => {
		expect(toggled('[[a.md]]')).toBe('[[a.md|-a]]');
		expect(toggled('[[a.md|-a]]')).toBe('[[a.md]]');
	});

	// As an older version wrote it, which the filter didn't read as leaving the author out.
	it('reads a label that names it with .md as naming it', () => {
		expect(toggled('[[a.md|-a.md]]')).toBe('[[a.md]]');
		expect(withPage(linkAt('[[a.md|see a.md, p. 3]]', 2)!, '4')).toBe('[[a.md|see a, p. 4]]');
	});

	// Only where the filter would read the name: not inside another word, and a dot is a dot.
	it('leaves .md alone where the label does not name it', () => {
		expect(withPage(linkAt('[[a.md|x-a.md, p. 3]]', 2)!, '4')).toBe('[[a.md|x-a.md, p. 4]]');
		expect(withPage(linkAt('[[a.b.md|see axb.md]]', 2)!, '4')).toBe('[[a.b.md|see axb.md, p. 4]]');
	});

	// The filter reads `-@a` as leaving the author out, and `@a` as naming them.
	it('reads an @ against the name as the filter does', () => {
		expect(toggled('[[a|-@a]]')).toBe('[[a|@a]]');
		expect(toggled('[[a|@a]]')).toBe('[[a|-@a]]');
		expect(toggled('[[a|see -@a, p. 4]]')).toBe('[[a|see @a, p. 4]]');
	});

	// Lua's %s is no no-break space, so the filter reads no name after one.
	it('reads a no-break space as the filter does', () => {
		expect(toggled('[[a|see\u00a0a, p. 4]]')).toBe('[[a|-a, p. 4]]');
	});

	it('keeps the page, and everything around the name', () => {
		expect(toggled('[[a|a, p. 4]]')).toBe('[[a|-a, p. 4]]');
		expect(toggled('[[a|-a, p. 4]]')).toBe('[[a|a, p. 4]]');
		expect(toggled('[[a|see a, p. 4, emphasis added]]')).toBe('[[a|see -a, p. 4, emphasis added]]');
		expect(toggled('[[a|see -a, p. 4, emphasis added]]')).toBe('[[a|see a, p. 4, emphasis added]]');
	});

	it('moves a page after # into the label', () => {
		expect(toggled('[[a#p. 12]]')).toBe('[[a|-a, p. 12]]');
		expect(toggled('[[a#Claim]]')).toBe('[[a|-a]]');
	});

	it('makes a label of your own the name, with its page', () => {
		expect(toggled('[[a|Marsh, p. 4]]')).toBe('[[a|-a, p. 4]]');
		expect(toggled('[[a|Marsh]]')).toBe('[[a|-a]]');
	});

	it('keeps a folder in the target but not in the label', () => {
		expect(toggled('[[Literature/a]]')).toBe('[[Literature/a|-a]]');
	});

	it('does not take a word that only starts with the name for it', () => {
		expect(toggled('[[a|about]]')).toBe('[[a|-a]]');
	});
});

describe('citeQuery', () => {
	/** The query at the end of the note, the cursor after its last character. */
	const found = (text: string) => citeQuery(text.slice(text.lastIndexOf('\n') + 1), () => text);
	const query = (text: string) => found(text)?.query ?? null;

	it('reads what follows an @ that starts a word', () => {
		expect(query('@marsh')).toBe('marsh');
		expect(query('As @marsh')).toBe('marsh');
		expect(query('Intro\n\nAs @marsh2024:a')).toBe('marsh2024:a');
	});

	it('says where the search starts, and whether the author is left out', () => {
		expect(found('As @marsh')).toEqual({ from: 3, query: 'marsh', page: '', author: true });
		expect(found('Marsh -@marsh')).toEqual({ from: 6, query: 'marsh', page: '', author: false });
		expect(found('-@marsh')).toEqual({ from: 0, query: 'marsh', page: '', author: false });
	});

	it('reads a page after #', () => {
		expect(found('As @marsh#12')).toEqual({ from: 3, query: 'marsh', page: '12', author: true });
		expect(found('Marsh -@marsh#12-14')).toEqual({ from: 6, query: 'marsh', page: '12-14', author: false });
		expect(found('As @marsh#')).toEqual({ from: 3, query: 'marsh', page: '', author: true });
		expect(found('As @#12')).toBeNull();
		expect(found('As @marsh#12#3')).toBeNull();
		expect(found('As @marsh#12 ')).toBeNull();
	});

	it('opens on the @ itself, a search for anything', () => {
		expect(found('As @')).toEqual({ from: 3, query: '', page: '', author: true });
		expect(found('Marsh -@')).toEqual({ from: 6, query: '', page: '', author: false });
		expect(found('@')).toEqual({ from: 0, query: '', page: '', author: true });
		expect(query('mail me@')).toBeNull();
		expect(query('As [@')).toBeNull();
		expect(query('As @ ')).toBeNull();
	});

	it('stops at a space', () => {
		expect(query('As @marsh ')).toBeNull();
		expect(query('As @marsh shows')).toBeNull();
	});

	it('leaves an @ inside a word, and pandoc’s own citations', () => {
		expect(query('mail me@example')).toBeNull();
		expect(query('see https://example.org/@user')).toBeNull();
		expect(query('as [@marsh')).toBeNull();
		expect(query('as [-@marsh')).toBeNull();
		expect(query('pre-@marsh')).toBeNull();
		expect(query('--@marsh')).toBeNull();
		expect(query('as shown (@mar')).toBeNull();
		expect(query('@marsh@x')).toBeNull();
	});

	it('leaves an @ inside a wikilink', () => {
		expect(query('see [[marsh2024|as @mar')).toBeNull();
		expect(query('see [[marsh2024]] and @mar')).toBe('mar');
	});

	it('leaves code alone', () => {
		expect(query('```python\nclass A:\n    @prop')).toBeNull();
		expect(query('```\ncode\n```\nAs @marsh')).toBe('marsh');
		expect(query('a `x` and `y = @prop')).toBeNull();
		expect(query('a `x @y` then @marsh')).toBe('marsh');
	});

	it('reads the note only when the line looks like a citation', () => {
		let read = 0;
		citeQuery('no citation here', () => {
			read++;
			return '';
		});
		expect(read).toBe(0);
	});
});
