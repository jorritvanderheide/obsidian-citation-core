import { describe, expect, it } from 'vitest';
import { commentSpans, dropPluginBlocks, splitComments, splitFrontmatter, stripBlockIds, stripComments, stripTags } from '../src/core/strip';

describe('splitFrontmatter', () => {
	it('splits the block off the top', () => {
		expect(splitFrontmatter('---\ntitle: A\n---\n# A\n')).toEqual({ yaml: 'title: A\n', body: '# A\n' });
	});

	it('finds the block after a byte order mark, which some Windows editors write', () => {
		expect(splitFrontmatter('\uFEFF---\nreviewer: Ann\n---\nText\n')).toEqual({ yaml: 'reviewer: Ann\n', body: 'Text\n' });
	});

	it('reads an empty block', () => {
		expect(splitFrontmatter('---\n---\nbody')).toEqual({ yaml: '', body: 'body' });
	});

	it('finds none unless it opens the note', () => {
		expect(splitFrontmatter('text\n---\na: b\n---\n')).toEqual({ yaml: null, body: 'text\n---\na: b\n---\n' });
	});
});

describe('stripComments', () => {
	it('removes an inline comment', () => {
		expect(stripComments('a %%private%% b')).toBe('a  b');
	});

	it('removes a comment across lines, down to one line break', () => {
		expect(stripComments('before\n\n%%\nfor me\n[[key]]\n%%\n\nafter')).toBe('before\n\n\n\nafter');
	});

	it('runs an unclosed comment to the end of the note, as Obsidian does', () => {
		expect(stripComments('kept %% not kept\nnor this')).toBe('kept ');
	});

	it('leaves %% in code alone', () => {
		expect(stripComments('`a %% b` and\n```\n%%\n```\n')).toBe('`a %% b` and\n```\n%%\n```\n');
	});

	it('removes an HTML comment, inline or across lines', () => {
		expect(stripComments('a <!-- private --> b\n<!--\nfor me\n-->\nc')).toBe('a  b\n\nc');
	});

	it('closes a comment only with its own kind of marker', () => {
		expect(stripComments('a <!-- 50%% sure --> b %% x --> y %% c')).toBe('a  b  c');
	});

	it('runs an unclosed HTML comment to the end of the note', () => {
		expect(stripComments('kept <!-- not kept\nnor this')).toBe('kept ');
	});

	it('leaves <!-- in code alone', () => {
		expect(stripComments('`<!-- a -->` and\n```html\n<!-- b -->\n```\n')).toBe('`<!-- a -->` and\n```html\n<!-- b -->\n```\n');
	});

	it('hides a comment after a line that opens with inline code', () => {
		expect(stripComments('```npm i``` installs it.\n\nMy point. %%private%%\n')).toBe('```npm i``` installs it.\n\nMy point. \n');
	});

	it('hides a comment after an escaped backtick', () => {
		expect(stripComments('Escape \\`, like so. %%private `code` here%% after\n\nNext.')).toBe('Escape \\`, like so.  after\n\nNext.');
	});

	it('hides a comment after a code span across a line break', () => {
		expect(stripComments('A `multi\nline` then %%secret%% and `x`.')).toBe('A `multi\nline` then  and `x`.');
	});

	it('hides code inside a comment', () => {
		expect(stripComments('a %% `code` %% b')).toBe('a  b');
	});
});

describe('dropPluginBlocks', () => {
	it('drops a block in each plugin language, by either fence', () => {
		const blocks = ['dataview', 'dataviewjs', 'tasks', 'query', 'base'].map((language) => `\`\`\`${language}\nLIST FROM #x\n\`\`\`\n`).join('\nText.\n');
		expect(dropPluginBlocks(blocks)).toBe('\nText.\n'.repeat(4));
		expect(dropPluginBlocks('a\n~~~~ dataview\nTABLE x\n~~~~\nb')).toBe('a\nb');
		expect(dropPluginBlocks('> [!info]\n> ```dataview\n> LIST\n> ```\n')).toBe('> [!info]\n');
	});

	it('keeps the block after one it drops, and every other language', () => {
		expect(dropPluginBlocks('```tasks\nnot done\n```\n```js\nx()\n```\n')).toBe('```js\nx()\n```\n');
		const kept = '```dataviews\nx\n```\n```python\nquery = 1\n```\nA `dataview` query in prose.\n';
		expect(dropPluginBlocks(kept)).toBe(kept);
	});
});

describe('stripTags', () => {
	it('leaves a word with # inside a link, which is a heading or a page', () => {
		expect(stripTags("See [[feal's #p. 12]] and [[x|a #b]] and #tag.\n")).toBe("See [[feal's #p. 12]] and [[x|a #b]] and tag.\n");
		expect(stripTags('See [[Marsh]]#draft here, and #tag.\n')).toBe('See [[Marsh]]#draft here, and tag.\n');
	});


	it('drops a line of tags, line and all', () => {
		expect(stripTags('Text.\n#todo #draft\r\n  #réflexion/deux  \nMore.\n#end')).toBe('Text.\nMore.\n');
	});

	it('keeps a tag in a sentence as its word', () => {
		expect(stripTags('About #project/alpha and #ideas.\n#first word')).toBe('About project/alpha and ideas.\nfirst word');
	});

	it('leaves what is no tag, and code, alone', () => {
		const text = '#1 in the list\n#1 #2\n[[note#Heading]] (#id) https://x.org/#top C# \n# Heading\n`#code` and\n```\n#tag\n```\n';
		expect(stripTags(text)).toBe(text);
	});
});

describe('stripBlockIds', () => {
	it('removes an ID at the end of a line', () => {
		expect(stripBlockIds('Paragraph. ^abc123\n- item ^li-1\r\nlast ^x')).toBe('Paragraph.\n- item\r\nlast');
	});

	it('empties a line that holds only an ID', () => {
		expect(stripBlockIds('| a |\n|---|\n\n^tbl\n\nafter')).toBe('| a |\n|---|\n\n\n\nafter');
	});

	it('leaves footnotes, IDs in links, mid-line carets and code alone', () => {
		const text = 'a[^1] and [[note#^abc]]\n2 ^ 3 is x^2^\n`code ^x`\n```\nline ^id\n```\n';
		expect(stripBlockIds(text)).toBe(text);
	});
});

describe('splitComments', () => {
	it('keeps the words of a %%comment%%, and where it stood', () => {
		expect(splitComments('One %%say\nthis%% two <!-- mine --> %%open')).toEqual({
			visible: 'One  two  ',
			comments: [
				{ at: 4, text: 'say\nthis' },
				{ at: 10, text: 'open' },
			],
		});
	});

	it('keeps code inside a comment as its words, and code outside as text', () => {
		expect(splitComments('`%%a%%` %%b `c` d%%')).toEqual({ visible: '`%%a%%` ', comments: [{ at: 8, text: 'b `c` d' }] });
	});
});

describe('commentSpans', () => {
	it('gives each comment from its opening marker past its closing one, and its words', () => {
		const text = 'One %%say\nthis%% two <!-- mine --> %%open';
		expect(commentSpans(text)).toEqual([
			{ from: 4, to: 16, html: false, words: 'say\nthis' },
			{ from: 21, to: 34, html: true, words: ' mine ' },
			{ from: 35, to: 41, html: false, words: 'open' },
		]);
		expect(text.slice(21, 34)).toBe('<!-- mine -->');
	});

	it('reads past code inside a comment, and no marker in code', () => {
		expect(commentSpans('`%%a%%` %%b `c%%` d%%')).toEqual([{ from: 8, to: 21, html: false, words: 'b `c%%` d' }]);
	});
});
