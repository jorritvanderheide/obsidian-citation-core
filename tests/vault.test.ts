import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { obsidianVault, type VaultApp } from '../src/vault';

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
