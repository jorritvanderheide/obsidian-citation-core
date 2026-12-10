// What the core asks of the vault, answered from Obsidian: where a link goes,
// the text of an embedded note, and a note's properties. The three plugins
// asked it alike, so it's here once. Only the parts of Obsidian it uses are
// named, by their shape, so the core needs no Obsidian at run time.
import { readFileSync } from 'fs';
import type { Vault } from './core/prepare';

/** The parts of Obsidian the vault's answers come from: `app.metadataCache`, and the desktop's `FileSystemAdapter`. */
export interface VaultApp {
	metadataCache: {
		getFirstLinkpathDest(linkpath: string, sourcePath: string): { path: string } | null;
		getFileCache(file: { path: string }): { frontmatter?: unknown } | null;
	};
	adapter: { getFullPath(path: string): string };
}

/**
 * The vault, as the note at `source` sees it. A link resolves as Obsidian
 * resolves it from there. An embedded note is read from disk, and never the
 * note itself: Obsidian shows nothing for a note that embeds itself.
 * `parseYaml` reads a properties block, and says when it can't.
 */
export function obsidianVault(app: VaultApp, source: string, parseYaml: (yaml: string) => unknown): Vault {
	const adapter = app.adapter;
	return {
		resolve: (linkpath) => {
			const dest = app.metadataCache.getFirstLinkpathDest(linkpath, source);
			if (!dest) return null;
			return { path: dest.path, file: adapter.getFullPath(dest.path), frontmatter: app.metadataCache.getFileCache(dest)?.frontmatter };
		},
		read: (path) => {
			if (path === source) return null;
			try {
				return readFileSync(adapter.getFullPath(path), 'utf8');
			} catch {
				return null;
			}
		},
		parseYaml,
	};
}
