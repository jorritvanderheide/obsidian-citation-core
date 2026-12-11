import { describe, expect, it } from 'vitest';
import { segments } from '../src/core/code';
import { stripComments } from '../src/core/strip';

describe('segments', () => {
	// Each of these took seconds to a minute when every level of nesting read
	// the rest of the line again. A note can be anything, so none may hang.
	it('reads a long line or a deep list in time linear in the note', () => {
		const notes = [
			'* '.repeat(50000) + 'x',
			'* '.repeat(50000) + '-',
			'- '.repeat(5000) + '\n' + (' '.repeat(10000) + 'x\n').repeat(200),
			'> '.repeat(50000) + 'x',
		];
		for (const note of notes) {
			const started = performance.now();
			segments(note);
			expect(performance.now() - started).toBeLessThan(1000);
		}
	});

	it('concatenates back to the note', () => {
		const text = 'a `b` c\n```js\n%% x\n```\nd ``e ` f`` g\n';
		expect(segments(text).map((segment) => segment.text).join('')).toBe(text);
	});

	it('marks fenced blocks and backtick spans as code', () => {
		expect(segments('a `b` c\n~~~\nd\n~~~\ne')).toEqual([
			{ code: false, text: 'a ' },
			{ code: true, text: '`b`' },
			{ code: false, text: ' c\n' },
			{ code: true, text: '~~~\nd\n~~~\n' },
			{ code: false, text: 'e' },
		]);
	});

	it('closes a fence only on the same character, at least as long', () => {
		const text = '````\n```\n~~~~\n````\nafter';
		expect(segments(text).at(-1)).toEqual({ code: false, text: 'after' });
		expect(segments(text)[0]?.text).toBe('````\n```\n~~~~\n````\n');
	});

	it('reads a line that opens with inline code as a line, not a fence', () => {
		expect(segments('```npm i``` installs it.\n\nMy point.')).toEqual([
			{ code: true, text: '```npm i```' },
			{ code: false, text: ' installs it.\n\nMy point.' },
		]);
		expect(segments('```js\nx\n```\n')).toEqual([{ code: true, text: '```js\nx\n```\n' }]);
	});

	it('reads an escaped backtick as text, and the rest of its run as a run', () => {
		expect(segments('a \\`` b` c')).toEqual([
			{ code: false, text: 'a \\`' },
			{ code: true, text: '` b`' },
			{ code: false, text: ' c' },
		]);
		expect(segments('\\\\`code`')).toEqual([
			{ code: false, text: '\\\\' },
			{ code: true, text: '`code`' },
		]);
	});

	it('keeps each fenced block a segment of its own, even right after another', () => {
		expect(segments('```a\nx\n```\n~~~b\ny\n~~~\n')).toEqual([
			{ code: true, text: '```a\nx\n```\n' },
			{ code: true, text: '~~~b\ny\n~~~\n' },
		]);
	});

	it('reads a fence in a list item or a quote', () => {
		expect(segments('1. Run:\n\n    ```sh\n    npm i %%\n    ```\n\n    Then.\n').filter((segment) => segment.code)).toEqual([
			{ code: true, text: '    ```sh\n    npm i %%\n    ```\n' },
		]);
		expect(segments('> [!example]\n> ```js\n> x %%\n> ```\n> After.\n').filter((segment) => segment.code)).toEqual([
			{ code: true, text: '> ```js\n> x %%\n> ```\n' },
		]);
	});

	it('keeps a fence in its list item past a line of code that looks like a quote', () => {
		const text = '* `opts` - an option,\nand its lazy line.\n\n  ```\n  > require()\n  ```\n\n  After %%private%%.\n';
		expect(stripComments(text)).toBe('* `opts` - an option,\nand its lazy line.\n\n  ```\n  > require()\n  ```\n\n  After .\n');
	});

	it('does not take a fence indented a little for one in a list item', () => {
		const text = ' - an item\n\n ```jsonc\n// %%kept%%\n{}\n```\n\nText %%private%%.\n';
		expect(stripComments(text)).toBe(' - an item\n\n ```jsonc\n// %%kept%%\n{}\n```\n\nText .\n');
	});

	it('ends a fence with the quote or the list item it is in, closed or not', () => {
		expect(stripComments('> ```js\n> x\n\nOutside %%private%%.\n')).toBe('> ```js\n> x\n\nOutside .\n');
		expect(stripComments('- a\n\n  ```js\n  x\n\nOutside %%private%%.\n')).toBe('- a\n\n  ```js\n  x\n\nOutside .\n');
	});

	it('takes a fence indented four spaces past its container for no fence', () => {
		expect(stripComments('Text\n\n    ```\n%%secret one%%\n\nMore %%secret two%% here')).toBe('Text\n\n    ```\n\n\nMore  here');
		expect(stripComments('Text\n    ```\n%%secret%%\n```\nAfter %%kept%%\n```\n')).toBe('Text\n    ```\n\n```\nAfter %%kept%%\n```\n');
		expect(stripComments('- a\n\n      ```\n  %%secret%%\n')).toBe('- a\n\n      ```\n  \n');
		expect(stripComments('- a\n\n     ```\n     %%kept%%\n')).toBe('- a\n\n     ```\n     %%kept%%\n');
	});

	it('closes a fence only on a fence indented three spaces at most, in the same quotes', () => {
		expect(stripComments('```\n    ```\n%%kept%%\n```\n%%secret%%\n')).toBe('```\n    ```\n%%kept%%\n```\n\n');
		expect(stripComments('~~~\n> ~~~\n%%kept%%\n~~~\n%%secret%%\n')).toBe('~~~\n> ~~~\n%%kept%%\n~~~\n\n');
	});

	it('reads a span across the lines of a paragraph in a quote, and not into an indented code block', () => {
		expect(stripComments('> a `x\n> b` %%secret%% `c`\n')).toBe('> a `x\n> b`  `c`\n');
		expect(stripComments('    a ` b\nc %%secret%% ` d\n')).toBe('    a ` b\nc  ` d\n');
		expect(stripComments('# a `x %%secret%%\nb`\n')).toBe('# a `x \nb`\n');
	});

	it('reads a blank line in a quote, and a list item in a quote, as CommonMark does', () => {
		expect(stripComments('> ``\n>\n%%secret%% ``\n')).toBe('> ``\n>\n ``\n');
		expect(stripComments('Text\n> 10) ```\n%%secret%% ```x```\n')).toBe('Text\n> 10) ```\n ```x```\n');
	});

	it('reads a span across a line break, within a paragraph', () => {
		expect(segments('A `multi\nline` then %% and `x`\n')).toEqual([
			{ code: false, text: 'A ' },
			{ code: true, text: '`multi\nline`' },
			{ code: false, text: ' then %% and ' },
			{ code: true, text: '`x`' },
			{ code: false, text: '\n' },
		]);
	});

	it('reads no span across a blank line or into a block of its own', () => {
		for (const text of ['a `x\n\nb` c', '- a `x\n- b` c', 'a `x\n# b` c', 'a `x\n> b` c', '| a `x |\n| b` c |']) {
			expect(segments(text).some((segment) => segment.code)).toBe(false);
		}
	});

	it('reads an unmatched backtick as text', () => {
		expect(segments('it`s')).toEqual([{ code: false, text: 'it`s' }]);
	});

	it('leaves backtick spans alone when asked for fences only', () => {
		expect(segments('a `b` c', false)).toEqual([{ code: false, text: 'a `b` c' }]);
	});
});
