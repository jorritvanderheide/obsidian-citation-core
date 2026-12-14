import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { delimiter, join } from 'path';
import type { App, FileSystemAdapter } from 'obsidian';
import { afterAll, describe, expect, expectTypeOf, it } from 'vitest';
import { ExportError } from '../src/pandoc';
import { bibliographyKeys, hardLineBreaks, noteText, obsidianVault, resourcePath, type NoteApp, type VaultApp } from '../src/vault';

const dir = mkdtempSync(join(tmpdir(), 'vault-test-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
writeFileSync(join(dir, 'Idea.md'), 'An idea.\n');

const app: VaultApp = {
	metadataCache: {
		getFirstLinkpathDest: (linkpath, source) =>
			linkpath === 'Idea' ? { path: 'Idea.md' } : linkpath === 'Paper' ? { path: 'Literature/Paper.md' } : linkpath === '../Paper' && source === 'Literature/Notes/Embedded.md' ? { path: 'Literature/Paper.md' } : null,
		getFileCache: (file) => (file.path === 'Literature/Paper.md' ? { frontmatter: { citekey: 'marsh2024' } } : null),
	},
	adapter: { getFullPath: (path) => join(dir, path) },
};

describe('obsidianVault', () => {
	const vault = obsidianVault(app, 'Chapter.md', () => ({}));

	it('resolves a link as Obsidian does, with the file on disk and its properties', () => {
		expect(vault.resolve('Paper')).toEqual({ path: 'Literature/Paper.md', file: join(dir, 'Literature/Paper.md'), frontmatter: { citekey: 'marsh2024' } });
		expect(vault.resolve('Nowhere')).toBeNull();
		// From an embedded note, for a link in it.
		expect(vault.resolve('../Paper')).toBeNull();
		expect(vault.resolve('../Paper', 'Literature/Notes/Embedded.md')?.path).toBe('Literature/Paper.md');
	});

	it('reads an embedded note, and never the note itself or one that is not there', () => {
		expect(vault.read?.('Idea.md')).toBe('An idea.\n');
		expect(obsidianVault(app, 'Idea.md', () => ({})).read?.('Idea.md')).toBeNull();
		expect(vault.read?.('Gone.md')).toBeNull();
	});
});

describe('what a run reads before pandoc', () => {
	const note = { path: 'Chapter.md' };
	const appWith = (leaves: { view: unknown }[], appJson: string | null): NoteApp => ({
		workspace: { getLeavesOfType: (type) => (type === 'markdown' ? leaves : []) },
		vault: {
			configDir: 'settings',
			read: (file) => Promise.resolve(`${file.path} on disk`),
			adapter: { read: (path) => (path === 'settings/app.json' && appJson !== null ? Promise.resolve(appJson) : Promise.reject(new Error('ENOENT'))) },
		},
	});

	it("takes Obsidian's own App and adapter", () => {
		expectTypeOf<App>().toExtend<NoteApp>();
		expectTypeOf<FileSystemAdapter>().toExtend<Parameters<typeof resourcePath>[0]>();
	});

	it("reads the note from an editor it's open in, and from the file otherwise", async () => {
		const editor = (path: string, text: string) => ({ view: { file: { path }, editor: { getValue: () => text } } });
		expect(await noteText(appWith([editor('Other.md', 'other'), editor('Chapter.md', 'as typed')], null), note)).toBe('as typed');
		// A view not loaded yet has no editor.
		expect(await noteText(appWith([{ view: { file: null } }, { view: {} }], null), note)).toBe('Chapter.md on disk');
	});

	it("reads the vault's line breaks, and Obsidian's default without app.json", async () => {
		expect(await hardLineBreaks(appWith([], '{"strictLineBreaks": true}'))).toBe(false);
		expect(await hardLineBreaks(appWith([], '{'))).toBe(true);
		expect(await hardLineBreaks(appWith([], null))).toBe(true);
	});

	it("looks for images in the vault, then the note's folder", () => {
		const adapter = { getBasePath: () => dir, getFullPath: (path: string) => join(dir, path) };
		expect(resourcePath(adapter, { path: 'Drafts/Chapter.md' })).toBe([dir, join(dir, 'Drafts')].join(delimiter));
	});

	it("reads every bibliography's keys, none without one, and says which it couldn't read", async () => {
		writeFileSync(join(dir, 'a.bib'), '@article{marsh2024, title = {Care}}\n');
		writeFileSync(join(dir, 'b.bib'), '@book{okafor2019, title = {Soil}}\n');
		expect(await bibliographyKeys([join(dir, 'a.bib'), join(dir, 'b.bib')], 'Due Credit')).toEqual(['marsh2024', 'okafor2019']);
		expect(await bibliographyKeys([], 'Due Credit')).toBeUndefined();
		const gone = join(dir, 'gone.bib');
		await expect(bibliographyKeys([gone], 'Take the Floor')).rejects.toThrow(
			new ExportError(`Take the Floor couldn't read the bibliography at ${gone}. Check that the file is there and that you can open it.`),
		);
		await expect(bibliographyKeys([gone], 'Take the Floor')).rejects.toBeInstanceOf(ExportError);
	});
});
