import { describe, expect, it } from 'vitest';
import { unshown } from '../src/core/unshown';

describe('unshown', () => {
	const note = [
		'> [!tip]- Fold me',
		'> A ==highlight== and $E=mc^2$, and ==another==.',
		'',
		'> [!warning]',
		'> > [!note] Inside',
		'',
		'![[bed.png|A bed|300]] ![[plan.png|200x100]] ![A chart|300](chart.png) ![[photo.png|A photo]]',
		'',
		'![[Other note]] ![[Other note#Why]] and [[#Method]], [[#^abc]], [[Other note#Why]].',
		'',
		'$$',
		'\\int_0^1 x\\,dx',
		'$$',
		'',
		'```mermaid',
		'graph TD; A-->B',
		'```',
		'',
		'> ```dataview',
		'> TABLE file.name',
		'> ```',
		'',
	].join('\n');

	it('lists each kind a post in Markdown shows otherwise, each as written, once, in order', () => {
		expect(unshown(note, 'markdown')).toEqual([
			{ kind: 'callout', written: ['[!tip]- Fold me', '[!warning]', '[!note] Inside'] },
			{ kind: 'highlight', written: ['==highlight==', '==another=='] },
			{ kind: 'width', written: ['![[bed.png|A bed|300]]', '![[plan.png|200x100]]', '![A chart|300](chart.png)'] },
			{ kind: 'math', written: ['$E=mc^2$', '$$\n\\int_0^1 x\\,dx\n$$'] },
			{ kind: 'mermaid', written: ['graph TD; A-->B'] },
			{ kind: 'embed', written: ['![[Other note]]', '![[Other note#Why]]'] },
			{ kind: 'plugin block', written: ['TABLE file.name'] },
			{ kind: 'link within', written: ['[[#Method]]', '[[#^abc]]'] },
		]);
	});

	it('leaves out highlights and widths for HTML, which keeps them', () => {
		expect(unshown(note, 'html').map((each) => each.kind)).toEqual(['callout', 'math', 'mermaid', 'embed', 'plugin block', 'link within']);
	});

	it('reads nothing in code, and lists nothing for a note with none of them', () => {
		expect(unshown('`==a==` and `[[#b]]`\n\n```\n> [!tip]\n$x$\n```\n\n> A quote, and a == b.\n', 'markdown')).toEqual([]);
	});

	it('names a block with nothing inside by its opening line', () => {
		expect(unshown('```mermaid\n```\n', 'markdown')).toEqual([{ kind: 'mermaid', written: ['```mermaid'] }]);
	});

	it('lists a Markdown embed of a file that is no image as left out, and keeps images and web addresses', () => {
		expect(unshown('![](Notes.md) ![](<My notes.md>) ![](paper.pdf) ![a](bed.png) ![b](https://x.org/a.png)\n', 'html')).toEqual([{ kind: 'embed', written: ['![](Notes.md)', '![](<My notes.md>)', '![](paper.pdf)'] }]);
	});

	it('reads a Markdown image as obsidian.lua does: a drive is no scheme, and what follows the extension makes it no image', () => {
		expect(unshown('![](C:/x/a.pdf) ![](pic.png#x) ![](C:/x/b.png) ![](data:image/png;base64,AA)\n', 'html')).toEqual([{ kind: 'embed', written: ['![](C:/x/a.pdf)', '![](pic.png#x)'] }]);
	});
});
