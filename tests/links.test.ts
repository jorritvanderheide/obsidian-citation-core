import { describe, expect, it } from 'vitest';
import { linkPosts, markdownLinks, wikilinked, wikilinks } from '../src/core/links';

describe('wikilinks', () => {
	it('lists each link with the words it shows, without embeds or code', () => {
		expect(wikilinks('[[a]] [[b#p. 3|see]] ![[c.png]] `[[d]]` [[Literature/e.md]] [[f#Why]] [[#Top]] [[g| ]]')).toEqual([
			{ target: 'a', words: 'a' },
			{ target: 'b#p. 3', words: 'see' },
			{ target: 'Literature/e.md', words: 'Literature/e.md' },
			{ target: 'f#Why', words: 'f' },
			{ target: '#Top', words: 'Top' },
			{ target: 'g', words: 'g' },
		]);
	});
});

describe('linkPosts', () => {
	const urlFor = (linkpath: string) => (linkpath === 'Notes/My idea' || linkpath === 'My idea' ? 'https://bw20.nl/log/my-idea/' : null);
	it('links a note with a post to the post, by its alias or its name', () => {
		expect(linkPosts('[[My idea]], [[Notes/My idea|that [idea]], [[My idea#Why]]', urlFor)).toBe(
			'[My idea](<https://bw20.nl/log/my-idea/>), [that \\[idea](<https://bw20.nl/log/my-idea/>), [My idea](<https://bw20.nl/log/my-idea/>)',
		);
	});
	it('leaves every other link, embed and code as written', () => {
		expect(linkPosts('[[Other]] ![[My idea]] `[[My idea]]` [[#Heading]]', urlFor)).toBe('[[Other]] ![[My idea]] `[[My idea]]` [[#Heading]]');
	});
});

describe('wikilinked', () => {
	// Obsidian writes a link to a note either way, as its "Use [[Wikilinks]]"
	// setting says, and reads both alike.
	it('makes a Markdown link to a file in the vault the wikilink Obsidian reads it as', () => {
		expect(wikilinked('See [Smith](smith-2017.md) and [the claim](Literature/a.md#Claim).')).toBe('See [[smith-2017\\|Smith]] and [[Literature/a#Claim\\|the claim]].');
		expect(wikilinked('[Lee](<Literature/Lee 2020.md>) and [Ann](Literature/Ann%20Marsh.md)')).toBe('[[Literature/Lee 2020\\|Lee]] and [[Literature/Ann Marsh\\|Ann]]');
	});

	it('reads a path without an extension as a note, as Obsidian does', () => {
		expect(wikilinked('[u](t) and [Lee](Literature/Lee%202020#Claim) and [v1](notes/v1.2%20draft)')).toBe('[[t\\|u]] and [[Literature/Lee 2020#Claim\\|Lee]] and [[notes/v1.2 draft\\|v1]]');
	});

	it('drops a title, and reads brackets in the words one level deep', () => {
		expect(wikilinked('[t](a.md "title") [s](b \'other\') [r](<c d.md> (third))')).toBe('[[a\\|t]] [[b\\|s]] [[c d\\|r]]');
		expect(wikilinked('[d [e] f](g.md) and [see [1]](h)')).toBe('[[g\\|d [e] f]] and [[h\\|see [1]]]');
	});

	it('reads a link after an escaped backslash, which an odd run of them escapes', () => {
		expect(wikilinked('\\\\[x](y.md) \\[x](y.md) \\\\\\[x](y.md)')).toBe('\\\\[[y\\|x]] \\[x](y.md) \\\\\\[x](y.md)');
	});

	it('leaves a web address, an anchor, an image and code alone', () => {
		const kept = '[site](https://example.org/a.md) [z](zotero://select/x) [up](#Intro) ![A chart](figure.png) `[x](y.md)`';
		expect(wikilinked(kept)).toBe(kept);
		expect(wikilinked('```\n[x](y.md)\n```\n')).toBe('```\n[x](y.md)\n```\n');
	});
});

describe('wikilinked, on what is no link to a note', () => {
	it('writes the pipe a table row needs, also in a row without a leading pipe, and reads parentheses in a path', () => {
		expect(wikilinked('| [Smith](smith-2017.md) | x |')).toBe('| [[smith-2017\\|Smith]] | x |');
		expect(wikilinked('a | [Smith](smith-2017.md)')).toBe('a | [[smith-2017\\|Smith]]');
		expect(wikilinked('[S](Literature/Smith%20(2017)%20Archive.md)')).toBe('[[Literature/Smith (2017) Archive\\|S]]');
	});

	it('leaves a link to anything but a note alone, so the check never lists it', () => {
		const kept = '[site](example.com) [d](folder/) [r](files/report.pdf) [p](scan.PNG#page=2)';
		expect(wikilinked(kept)).toBe(kept);
	});

	it('leaves an image inside a link, a footnote, an escaped bracket, and math alone', () => {
		const kept = '[![img](a.png)](b.md) Claim[^1](2019) \\[x](y.md) $f[x](y.md)$ $$E[X](t.md)$$';
		expect(wikilinked(kept)).toBe(kept);
	});

	it('leaves a link alone whose path decodes to what a wikilink can not hold', () => {
		const kept = '[a](x%7Cy.md) [b](x%5D.md) [c](a%23b.md) [d [e [f]]](g.md)';
		expect(wikilinked(kept)).toBe(kept);
	});
});

describe('wikilinked, around math', () => {
	// Math is found as pandoc finds it, so a link next to dollar signs that are
	// no math is still read, and one inside math is not.
	it('reads a link between escaped dollars, prices and math that a blank line ends', () => {
		expect(wikilinked('\\$5 for [x](y.md), \\$6')).toBe('\\$5 for [[y\\|x]], \\$6');
		expect(wikilinked('$5 for [x](y.md) or $6')).toBe('$5 for [[y\\|x]] or $6');
		expect(wikilinked('$$a\n\n[x](y.md) $$')).toBe('$$a\n\n[[y\\|x]] $$');
		expect(wikilinked('$a\nb\n[x](y.md) c$')).toBe('$a\nb\n[[y\\|x]] c$');
	});

	it('leaves a link in math alone, across one line break, and past an escaped dollar in it', () => {
		const kept = '$a +\n[x](y.md)$ and $a \\$ [x](y.md)$ and $$\n[x](y.md)\n$$ and $x$';
		expect(wikilinked(kept)).toBe(kept);
	});
});

describe('wikilinks, with a bracket in the alias', () => {
	it('reads a ] in an alias, as pandoc does, unless it closes the link', () => {
		expect(wikilinks('[[k|a [b] c]] and [[k2|x]y]]')).toEqual([
			{ target: 'k', words: 'a [b] c' },
			{ target: 'k2', words: 'x]y' },
		]);
	});
});

describe('markdownLinks', () => {
	it('gives each link to a note with where it stands, its words and the note', () => {
		const text = 'See [Smith](smith-2017.md), [](Literature/Lee%202020#Claim) and [site](https://example.org).';
		expect(markdownLinks(text)).toEqual([
			{ from: 4, to: 26, words: 'Smith', target: 'smith-2017' },
			{ from: 28, to: 59, words: '', target: 'Literature/Lee 2020#Claim' },
		]);
		expect(text.slice(4, 26)).toBe('[Smith](smith-2017.md)');
	});

	it('reads the text as given, code and all', () => {
		expect(markdownLinks('`[x](y.md)`')).toEqual([{ from: 1, to: 10, words: 'x', target: 'y' }]);
	});
});
