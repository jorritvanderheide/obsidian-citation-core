import { describe, expect, it } from 'vitest';
import { prepare, type Linked, type Vault } from '../src/core/prepare';

// A vault, as the note being exported sees it.
const notes: Record<string, Linked> = {
	'Marsh (2024) The Quiet Archive': { path: 'Literature/Marsh (2024) The Quiet Archive.md', file: '/v/Literature/Marsh (2024) The Quiet Archive.md', frontmatter: { citekey: 'marsh2024' } },
	okafor2019: { path: 'Literature/okafor2019.md', file: '/v/Literature/okafor2019.md', frontmatter: {} },
	'My idea': { path: 'Notes/My idea.md', file: '/v/Notes/My idea.md', frontmatter: { tags: ['idea'] } },
	'figure.png': { path: 'Attachments/figure.png', file: 'C:\\v\\Attachments\\figure.png', frontmatter: undefined },
	// Obsidian resolves an empty linkpath to the note itself: here, a paper note.
	'': { path: 'Literature/lindqvist2025.md', file: '/v/Literature/lindqvist2025.md', frontmatter: { citekey: 'lindqvist2025' } },
	// Named by Paper Trail for a key a note's name can't have.
	'jones-2019': { path: 'Literature/jones-2019.md', file: '/v/Literature/jones-2019.md', frontmatter: { citekey: 'jones/2019' } },
};
const vault: Vault = {
	resolve: (linkpath) => notes[linkpath] ?? null,
	parseYaml: (yaml) => (yaml.includes('title: Old') ? { title: 'Old', tags: ['private'], author: 'Ann' } : {}),
};
const options = { name: 'note', keyProperty: 'citekey', noteStyle: false };

describe('prepare', () => {
	it('cites a paper linked in a property that goes into the document, which pandoc reads as Markdown', () => {
		const abstracted: Vault = { ...vault, parseYaml: () => ({ abstract: 'Builds on [[Marsh (2024) The Quiet Archive]].', keywords: ['[[jones-2019|Jones]]'] }) };
		expect(prepare('---\nabstract: x\n---\nText.\n', abstracted, options).citationKeys).toEqual({ 'Marsh (2024) The Quiet Archive': 'marsh2024', 'jones-2019': 'jones/2019' });
	});

	it('makes the note pandoc input, every step in its order', () => {
		const note = [
			'---',
			'title: Old',
			'---',
			'# On archives',
			'',
			'## Argument',
			'',
			'As [[Marsh (2024) The Quiet Archive|Marsh, p. 4]] shows. %%not for you%% ^abc123',
			'',
			'![[figure.png|300]]',
			'',
		].join('\n');
		expect(prepare(note, vault, options)).toEqual({
			markdown: ['', '# Argument', '', 'As [[Marsh (2024) The Quiet Archive|Marsh, p. 4]] shows.', '', '![](<C:/v/Attachments/figure.png>){width=300px}', ''].join('\n'),
			metadata: { title: 'On archives', 'reference-section-title': 'References', author: 'Ann' },
			citationKeys: { 'Marsh (2024) The Quiet Archive': 'marsh2024' },
			linkOf: expect.any(Function) as unknown,
			unpublished: [],
			unshown: [],
		});
	});

	it('says what each linked note is, and gives the filter the key of each paper note', () => {
		const prepared = prepare('[[okafor2019#p. 3]] [[Marsh (2024) The Quiet Archive]] [[new2025]] [[My idea]] [[figure.png]]', vault, options);
		expect(['okafor2019', 'Marsh (2024) The Quiet Archive', 'new2025', 'My idea', 'figure.png'].map(prepared.linkOf)).toEqual([{ kind: 'note' }, { kind: 'paper', key: 'marsh2024' }, null, { kind: 'note' }, { kind: 'note' }]);
		expect(prepared.citationKeys).toEqual({ 'Marsh (2024) The Quiet Archive': 'marsh2024' });
	});

	it('reads no link in a comment, and no link within the note, though it resolves to a paper', () => {
		expect(prepare('[[Marsh (2024) The Quiet Archive]] %%[[jones-2019]]%%', vault, options).citationKeys).toEqual({ 'Marsh (2024) The Quiet Archive': 'marsh2024' });
		const within = prepare('[[#Summary]] [[#Summary|the summary]]', vault, options);
		expect(within.markdown).toBe('[[#Summary]] [[#Summary|the summary]]');
		expect(within.citationKeys).toEqual({});
	});

	it('keeps %% in code in an HTML block, which pandoc reads as Markdown, and the rest of the note after it', () => {
		const details = prepare('# Notes\n\n<details>\n<summary>MATLAB</summary>\nCells start with `%%` in MATLAB.\n</details>\n\n## Results\n\nThe effect was large [[smith2020]].\n', vault, options).markdown;
		expect(details).toContain('Cells start with `%%` in MATLAB.');
		expect(details).toContain('The effect was large [[smith2020]].');
		expect(prepare('<br>\nType `%%` to comment.\n\n## Next\n\nMore.\n', vault, options).markdown).toContain('Type `%%` to comment.\n\n# Next\n\nMore.');
		expect(prepare('<p>Format with `"%%d" % n`.</p>\n\nMore.\n', vault, options).markdown).toBe('<p>Format with `"%%d" % n`.</p>\n\nMore.\n');
	});

	it('keeps %% in code in an indented code block, and the rest of the note after it', () => {
		expect(prepare('Run:\n\n    printf `%%d`\n\nThen more.\n', vault, options).markdown).toBe('Run:\n\n    printf `%%d`\n\nThen more.\n');
	});

	it('leaves an embedded note out, and keeps an embedded image', () => {
		expect(prepare('Intro.\n\n![[My idea]]\n\n![[figure.png]]\n', vault, options).markdown).toBe('Intro.\n\n\n![](<C:/v/Attachments/figure.png>)\n');
	});

	it('leaves an Excalidraw drawing out, which Obsidian draws as a picture', () => {
		const drawings: Vault = {
			...vault,
			resolve: (linkpath) =>
				({ 'Plan.excalidraw': { path: 'Plan.excalidraw.md', file: '/v/Plan.excalidraw.md', frontmatter: { 'excalidraw-plugin': 'parsed' } }, Sketch: { path: 'Sketch.md', file: '/v/Sketch.md', frontmatter: { 'excalidraw-plugin': 'parsed' } } })[linkpath] ?? null,
			read: () => '==⚠ Switch to EXCALIDRAW VIEW==\n\n# Excalidraw Data\n\nLabel text\n',
		};
		expect(prepare('Intro.\n\n![[Plan.excalidraw]]\n\n![[Sketch]]\n', drawings, options).markdown).toBe('Intro.\n\n\n');
	});

	it('puts an embedded note in when the vault can read it, and checks and cites its links as the note', () => {
		const texts: Record<string, string> = {
			'Notes/My idea.md': '---\ntags: [idea]\n---\n# Idea\n\nAs [[Marsh (2024) The Quiet Archive|Marsh]] and [[okafor2019]] show. %%mine%% ^idea\n',
		};
		const reading: Vault = { ...vault, read: (path) => texts[path] ?? null };
		const { markdown, citationKeys } = prepare('Intro.\n\n![[My idea]]\n\n![[My idea#^idea]]\n\n![[figure.png]]\n', reading, options);
		expect(markdown).toBe('Intro.\n\n\nAs [[Marsh (2024) The Quiet Archive|Marsh]] and [[okafor2019]] show.\n\n\n\nAs [[Marsh (2024) The Quiet Archive|Marsh]] and [[okafor2019]] show.\n\n\n![](<C:/v/Attachments/figure.png>)\n');
		expect(citationKeys).toEqual({ 'Marsh (2024) The Quiet Archive': 'marsh2024' });
	});

	it('reads the links and images of an embedded note from that note, as Obsidian does with relative paths', () => {
		const files: Record<string, Linked> = {
			'Literature/Marsh (2024) The Quiet Archive.md': notes['Marsh (2024) The Quiet Archive']!,
			'Notes/My idea.md': notes['My idea']!,
			'Chapters/fig.png': { path: 'Chapters/fig.png', file: '/v/Chapters/fig.png', frontmatter: undefined },
			'Chapters/Part 1/Method.md': { path: 'Chapters/Part 1/Method.md', file: '/v/Chapters/Part 1/Method.md', frontmatter: {} },
		};
		// Obsidian's relative paths: from the folder of the note the link is in.
		const relative: Vault = {
			...vault,
			resolve: (linkpath, from = 'Thesis.md') => {
				const parts = from.split('/').slice(0, -1);
				for (const part of linkpath.split('/')) {
					if (part !== '..') parts.push(part);
					else if (parts.pop() === undefined) return null;
				}
				const path = parts.join('/');
				return files[path] ?? files[`${path}.md`] ?? null;
			},
			read: (path) => (path === 'Chapters/Part 1/Method.md' ? 'As [[../../Literature/Marsh (2024) The Quiet Archive]] and [the idea](../../Notes/My%20idea.md) show.\n\n![Figure](../fig.png)\n' : null),
		};
		const { markdown, citationKeys } = prepare('![[Chapters/Part 1/Method]]\n', relative, options);
		expect(citationKeys).toEqual({ 'Literature/Marsh (2024) The Quiet Archive': 'marsh2024' });
		expect(markdown).toBe('\nAs [[Literature/Marsh (2024) The Quiet Archive]] and [[Notes/My idea\\|the idea]] show.\n\n![Figure](<C:/v/Chapters/fig.png>)\n\n'.replace('C:/v', '/v'));
	});

	it('gives the key of a note named for a key it can\'t have, and of a Markdown link to it', () => {
		const prepared = prepare('Quoted [[jones-2019|jones-2019, p. 12]] and [Jones](jones-2019.md).\n', vault, options);
		expect(prepared.markdown).toContain('[[jones-2019\\|Jones]]');
		expect(prepared.citationKeys).toEqual({ 'jones-2019': 'jones/2019' });
	});
});

describe('a post', () => {
	const posts: Record<string, string> = { 'My idea': 'https://bw20.nl/log/my-idea/' };
	const post = { ...options, post: 'markdown' as const, postOf: (linkpath: string) => posts[linkpath] ?? null };
	const withDraft: Record<string, Linked> = { ...notes, Draft: { path: 'Notes/Draft.md', file: '/v/Notes/Draft.md', frontmatter: {} }, 'paper.pdf': { path: 'Attachments/paper.pdf', file: '/v/Attachments/paper.pdf', frontmatter: undefined } };
	const draftVault: Vault = { ...vault, resolve: (linkpath) => withDraft[linkpath] ?? null };

	it('links a note that is a post to the post, and leaves a paper a citation', () => {
		const { markdown } = prepare('See [[My idea|this idea]], [[My idea#Why]] and [[Marsh (2024) The Quiet Archive]].', draftVault, post);
		expect(markdown).toBe('See [this idea](<https://bw20.nl/log/my-idea/>), [My idea](<https://bw20.nl/log/my-idea/>) and [[Marsh (2024) The Quiet Archive]].');
	});

	it('lists the notes it links to that have no post, by the words the post shows, each once, and not papers, files or posts', () => {
		const { unpublished } = prepare('[[Draft]], [[Draft|again]], [[Draft#Why]], [[Draft| again ]], [[My idea]], [[Marsh (2024) The Quiet Archive]], [[paper.pdf]], [[Nowhere]].', draftVault, post);
		expect(unpublished).toEqual([
			{ words: 'Draft', note: 'Draft' },
			{ words: 'again', note: 'Draft' },
		]);
	});

	it('lists an embed as left out only when it is, not a note the vault can read and puts in', () => {
		const reading: Vault = { ...draftVault, read: (path) => (path === 'Notes/Draft.md' ? 'Draft text.\n' : null) };
		expect(prepare('![[Draft]]\n\n![[paper.pdf]]\n', reading, post).unshown).toEqual([{ kind: 'embed', written: ['![[paper.pdf]]'] }]);
		expect(prepare('![[Draft]]\n', draftVault, post).unshown).toEqual([{ kind: 'embed', written: ['![[Draft]]'] }]);
	});

	it('gives pandoc a post\'s metadata', () => {
		expect(prepare('# Title\n\nText.', draftVault, post).metadata).toEqual({ title: 'Title' });
	});

	it('lists what it won\'t show as Obsidian does, from the note without its comments', () => {
		const note = '---\ntitle: Old\n---\n> [!tip] Title\n> ==Marked== %%==hidden== [[#Hidden]]%% and [[#Method]].\n';
		expect(prepare(note, draftVault, post).unshown).toEqual([
			{ kind: 'callout', written: ['[!tip] Title'] },
			{ kind: 'highlight', written: ['==Marked=='] },
			{ kind: 'link within', written: ['[[#Method]]'] },
		]);
		expect(prepare(note, draftVault, { ...post, post: 'html' }).unshown.map((each) => each.kind)).toEqual(['callout', 'link within']);
	});

	it('leaves links alone, and lists nothing, for a document', () => {
		const { markdown, unpublished } = prepare('[[My idea]] and [[Draft]].', draftVault, options);
		expect(markdown).toBe('[[My idea]] and [[Draft]].');
		expect(unpublished).toEqual([]);
		expect(prepare('==Marked==', draftVault, options).unshown).toEqual([]);
	});
});

describe('a note read as slides', () => {
	it('keeps its first heading on its slide, and every heading at its level', () => {
		const { markdown, metadata } = prepare('# On archives\n\n## Argument\n', vault, { ...options, slides: true });
		expect(markdown).toBe('# On archives\n\n## Argument\n');
		expect(metadata.title).toBe('note');
	});

	it('still reads its links and resolves its images', () => {
		const { markdown, citationKeys } = prepare('[[Marsh (2024) The Quiet Archive]] ![[figure.png]]', vault, { ...options, slides: true });
		expect(citationKeys).toEqual({ 'Marsh (2024) The Quiet Archive': 'marsh2024' });
		expect(markdown).toContain('![](<C:/v/Attachments/figure.png>)');
	});
});
