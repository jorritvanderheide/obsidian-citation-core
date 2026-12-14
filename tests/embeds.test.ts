import { describe, expect, it } from 'vitest';
import { embedNotes, imageEmbeds, imageLinks } from '../src/core/embeds';

describe('imageLinks', () => {
	it('leaves out a file in the vault that is no image, which pandoc would pack into the export whole', () => {
		const files = (linkpath: string) => (['Private.md', 'paper.pdf'].includes(linkpath) ? `/v/${linkpath}` : null);
		expect(imageLinks('Before ![](Private.md) and ![x](paper.pdf) after, ![](Elsewhere.md).', files)).toBe('Before  and  after, ![](Elsewhere.md).');
	});

	const files: Record<string, string> = { 'bed.png': '/vault/Attachments/bed.png', 'Garden/my bed.jpg': '/vault/Garden/my bed.jpg', '../Attachments/bed.png': '/vault/Attachments/bed.png' };
	const resolve = (linkpath: string) => files[linkpath] ?? null;

	// As obsidian.lua reads it: a scheme has two letters or more, so `C:` is a drive.
	it('asks Obsidian about a path on a Windows drive, and leaves an address alone', () => {
		const asked: string[] = [];
		const ask = (linkpath: string) => (asked.push(linkpath), null);
		expect(imageLinks('![](C:/x/b.png) ![](https://example.org/b.png)', ask)).toBe('![](C:/x/b.png) ![](https://example.org/b.png)');
		expect(asked).toEqual(['C:/x/b.png']);
	});

	it('points a markdown image at the file Obsidian would show', () => {
		expect(imageLinks('![A raised bed](bed.png)', resolve)).toBe('![A raised bed](</vault/Attachments/bed.png>)');
		expect(imageLinks('![](../Attachments/bed.png)', resolve)).toBe('![](</vault/Attachments/bed.png>)');
	});

	it('decodes %20, and reads a path in <…>', () => {
		expect(imageLinks('![Mine](Garden/my%20bed.jpg) ![Mine](<Garden/my bed.jpg>)', resolve)).toBe('![Mine](</vault/Garden/my bed.jpg>) ![Mine](</vault/Garden/my bed.jpg>)');
	});

	it('keeps a title, and reads |300 as a width, in a table cell too', () => {
		expect(imageLinks('![A bed](bed.png "In March")', resolve)).toBe('![A bed](</vault/Attachments/bed.png> "In March")');
		expect(imageLinks('![A bed|300](bed.png) | ![A bed\\|640x480](bed.png) |', resolve)).toBe('![A bed](</vault/Attachments/bed.png>){width=300px} | ![A bed](</vault/Attachments/bed.png>){width=640px} |');
	});

	it('leaves web addresses, files that are no image, images it can\'t find, and code as written', () => {
		const text = '![Map](https://example.org/map.png) ![](data:image/png;base64,AAAA) ![Paper](paper.pdf) ![Gone](gone.png) `![A bed](bed.png)` [A link](bed.png)';
		expect(imageLinks(text, resolve)).toBe(text);
	});
});

describe('imageEmbeds', () => {
	const resolve = (linkpath: string) => (linkpath === 'missing.png' ? null : `/vault/Attachments/${linkpath}`);

	it('turns an image embed into a markdown image of the resolved file', () => {
		expect(imageEmbeds('![[diagram.png]]', resolve)).toBe('![](</vault/Attachments/diagram.png>)');
	});

	it('reads |300 as a width and other text as a description', () => {
		expect(imageEmbeds('![[a.png|300]] ![[b.jpg|640x480]] ![[c.svg|A chart]]', resolve)).toBe(
			'![](</vault/Attachments/a.png>){width=300px} ![](</vault/Attachments/b.jpg>){width=640px} ![A chart](</vault/Attachments/c.svg>)',
		);
	});

	it('reads a width after a description, |A chart|300', () => {
		expect(imageEmbeds('![[a.png|A chart|300]] ![[b.jpg|A bed|640x480]] ![[c.svg|300|A chart]]', resolve)).toBe(
			'![A chart](</vault/Attachments/a.png>){width=300px} ![A bed](</vault/Attachments/b.jpg>){width=640px} ![300|A chart](</vault/Attachments/c.svg>)',
		);
	});

	it('reads an embed whose pipe a table cell escaped', () => {
		expect(imageEmbeds('| ![[a.png\\|300]] |', resolve)).toBe('| ![](</vault/Attachments/a.png>){width=300px} |');
		expect(imageEmbeds('| ![[a.png\\|A chart\\|300]] |', resolve)).toBe('| ![A chart](</vault/Attachments/a.png>){width=300px} |');
	});

	it('leaves an unresolved image, for pandoc to name, and code as written', () => {
		const text = '![[missing.png]] `![[a.png]]` `![[Chapter 1]]`';
		expect(imageEmbeds(text, resolve)).toBe(text);
	});

	it('drops every other embed: a note, a section, a block, a PDF and a canvas', () => {
		expect(imageEmbeds('See ![[Chapter 1]], ![[Chapter 1#Method]], ![[Chapter 1#^abc]], ![[paper.pdf#page=3]] and ![[Map.canvas]].', resolve)).toBe('See , , ,  and .');
	});

	it('takes the line of an embed on a line of its own with it', () => {
		expect(imageEmbeds('Before.\n\n![[Chapter 1]]\n\n  ![[paper.pdf]]  \r\nAfter.\n![[Chapter 2]]', resolve)).toBe('Before.\n\n\nAfter.\n');
		expect(imageEmbeds('Before.\n![[a.png]]\n', resolve)).toBe('Before.\n![](</vault/Attachments/a.png>)\n');
	});
});

describe('embedNotes', () => {
	it('puts in the whole code block above a block ID on a line of its own, blank lines in it and all', () => {
		const other = 'Intro.\n\n```python\nx = 1\n\ny = 2\n```\n^code1\n';
		expect(embedNotes('![[Other#^code1]]\n\nAfter here.\n', (path) => (path === 'Other' ? { path: 'Other.md', text: other } : null))).toBe('\n```python\nx = 1\n\ny = 2\n```\n\n\nAfter here.\n');
	});

	it('takes a paragraph right under a code block without any of the code', () => {
		const other = '```\na\n\nb\n```\nThe finding holds. ^find\n\n```\nc\n```\n\n^alone\n';
		const found = (path: string) => (path === 'Other' ? { path: 'Other.md', text: other } : null);
		expect(embedNotes('![[Other#^find]]\n', found)).toBe('\nThe finding holds. ^find\n\n');
		expect(embedNotes('![[Other#^alone]]\n', found)).toBe('\n```\nc\n```\n\n');
	});

	const vault: Record<string, string> = {
		Method: '---\ntags: [draft]\n---\nWe asked people. %%ask Ann%%\n\nThen we counted.\n',
		Draft: '# Draft\n\nIntro.\n\n## Method\n\nWe asked.\n\n### Detail\n\nIn May.\n\n## Results\n\nIt worked.\n\n```\n## Method\n```\n',
		Blocks: 'Before.\n\nA claim\nover two lines. ^claim\n\n- one\n- two ^item\n  - nested\n- three\n\n| a |\n| - |\n\n^table\n',
		Open: 'Visible. %%never closed\n',
		Loop: 'Loop ![[Loop]] and ![[Back]].\n',
		Back: 'Back ![[Loop]].\n',
		Noted: 'Claim.[^1]\n\n[^1]: Embedded note.\n',
		Nested: 'Outer ![[Method]]\n',
		Titled: '---\na: b\n---\n\n# Title %%draft%%\n\nFirst.\n\n# Part two\n\nSecond.\n',
	};
	const note = (linkpath: string) => (linkpath in vault ? { path: `${linkpath}.md`, text: vault[linkpath]! } : null);

	it('puts a note in, without its properties and comments', () => {
		expect(embedNotes('Intro.\n\n![[Method]]\n\nEnd.\n', note)).toBe('Intro.\n\n\nWe asked people. \n\nThen we counted.\n\n\nEnd.\n');
	});

	it('closes a comment left open in the embedded note before the note goes on', () => {
		expect(embedNotes('![[Open]]\n\nMine.\n', note)).toBe('\nVisible.\n\n\nMine.\n');
	});

	it('leaves out the title of a whole note, its leading H1, and keeps an H1 further down', () => {
		expect(embedNotes('![[Draft]]\n', note)).toBe('\nIntro.\n\n## Method\n\nWe asked.\n\n### Detail\n\nIn May.\n\n## Results\n\nIt worked.\n\n```\n## Method\n```\n\n');
		expect(embedNotes('![[Titled]]\n', note)).toBe('\nFirst.\n\n# Part two\n\nSecond.\n\n');
		expect(embedNotes('![[Draft#Draft]]\n', note)).toContain('# Draft\n');
	});

	it('puts a heading in with its section, down to the next heading as high, and finds it as a link names it', () => {
		expect(embedNotes('![[Draft#Method]]\n', note)).toBe('\n## Method\n\nWe asked.\n\n### Detail\n\nIn May.\n\n');
		expect(embedNotes('![[Draft#Draft#Detail]]\n', note)).toBe('\n### Detail\n\nIn May.\n\n');
		expect(embedNotes('![[Draft#results]]\n', note)).toBe('\n## Results\n\nIt worked.\n\n```\n## Method\n```\n\n');
	});

	it('puts in the paragraph a block ID ends, a list item with what is nested, or the block above a lone ID', () => {
		expect(embedNotes('![[Blocks#^claim]]\n', note)).toBe('\nA claim\nover two lines. ^claim\n\n');
		expect(embedNotes('![[Blocks#^item]]\n', note)).toBe('\n- two ^item\n  - nested\n\n');
		expect(embedNotes('![[Blocks#^table]]\n', note)).toBe('\n| a |\n| - |\n\n');
	});

	it('goes on under a quote or a list item', () => {
		expect(embedNotes('> ![[Method]]\n', note)).toBe('> \n> We asked people. \n>\n> Then we counted.\n>\n');
		expect(embedNotes('- ![[Method]]\n- next\n', note)).toBe('- We asked people. \n\n  Then we counted.\n\n- next\n');
	});

	it('splits a paragraph around an embed in a sentence', () => {
		expect(embedNotes('See ![[Blocks#^claim]] here.\n', note)).toBe('See \n\nA claim\nover two lines. ^claim\n\n here.\n');
	});

	it('reads embeds in an embedded note, but never one of a note it is inside', () => {
		expect(embedNotes('![[Nested]]\n', note)).toBe('\nOuter \n\nWe asked people. \n\nThen we counted.\n\n');
		expect(embedNotes('![[Loop]]\n', note)).toBe('\nLoop ![[Loop]] and \n\nBack ![[Loop]].\n\n.\n\n');
	});

	it('gives an embedded note its own footnote labels', () => {
		expect(embedNotes('Mine.[^1]\n\n![[Noted]]\n\n[^1]: Mine.\n', note)).toBe('Mine.[^1]\n\n\nClaim.[^1-embed1]\n\n[^1-embed1]: Embedded note.\n\n\n[^1]: Mine.\n');
	});

	it('leaves an image, a note it cannot read, a part that is not there, a table row and code as written', () => {
		const text = '![[a.png]] ![[Gone]] ![[Draft#Nothing]] ![[Blocks#^none]] `![[Method]]`\n\n| ![[Method]] |\n\n```\n![[Method]]\n```\n';
		expect(embedNotes(text, note)).toBe(text);
	});
});
