// What the core asks of the vault, answered from Obsidian: where a link goes,
// the text of an embedded note, and a note's properties. The three plugins
// asked it alike, so it's here once, and so is what each run reads before
// pandoc: the note as it is in the editor, the vault's line breaks, where its
// images are, and the bibliography's keys. Only the parts of Obsidian it uses
// are named, by their shape, so the core needs no Obsidian at run time.
import { readFileSync } from 'fs';
import { readFile } from 'fs/promises';
import { delimiter, dirname } from 'path';
import { bibEntries } from './core/bibliography';
import { lineBreaks } from './core/document';
import type { Vault } from './core/prepare';
import { ExportError } from './pandoc';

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
 * resolves it from there, or from an embedded note, for a link in it. An embedded note is read from disk, and never the
 * note itself: Obsidian shows nothing for a note that embeds itself.
 * `parseYaml` reads a properties block, and says when it can't.
 */
export function obsidianVault(app: VaultApp, source: string, parseYaml: (yaml: string) => unknown): Vault {
	const adapter = app.adapter;
	return {
		resolve: (linkpath, from = source) => {
			const dest = app.metadataCache.getFirstLinkpathDest(linkpath, from);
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

/** The parts of Obsidian a run reads the note with: its open editors, the vault's files, and its settings folder. */
export interface NoteApp {
	workspace: { getLeavesOfType(type: string): { view: unknown }[] };
	vault: { configDir: string; read(file: { path: string }): Promise<string>; adapter: { read(path: string): Promise<string> } };
}

/**
 * The note's text: an editor's when the note is open in one, since the file
 * can be a couple of seconds behind what you just typed, and the file's
 * otherwise.
 */
export async function noteText(app: NoteApp, file: { path: string }): Promise<string> {
	for (const leaf of app.workspace.getLeavesOfType('markdown')) {
		// A view not loaded yet has no editor, and its file is as it was.
		const view = leaf.view as { file?: { path: string } | null; editor?: { getValue(): string } };
		if (view.file?.path === file.path && view.editor) return view.editor.getValue();
	}
	return app.vault.read(file);
}

/**
 * Whether one newline in a note is a line break, as `lineBreaks` reads it from
 * the vault's `app.json`, which holds the setting, since the plugin API does
 * not. Without the file, or with one that doesn't parse, Obsidian's default.
 */
export async function hardLineBreaks(app: NoteApp): Promise<boolean> {
	let config: unknown = null;
	try {
		config = JSON.parse(await app.vault.adapter.read(`${app.vault.configDir}/app.json`));
	} catch {
		// No app.json, or one that does not parse.
	}
	return lineBreaks(config);
}

/**
 * Where pandoc looks for the note's images: the vault, then the note's own
 * folder. `adapter` is the desktop's `FileSystemAdapter`.
 */
export function resourcePath(adapter: { getBasePath(): string; getFullPath(path: string): string }, file: { path: string }): string {
	return [adapter.getBasePath(), dirname(adapter.getFullPath(file.path))].join(delimiter);
}

/**
 * Every key in the bibliographies at `paths`, for the filter, or undefined
 * when there are none, so a run goes without citations. Read here: in Lua the
 * filter would open a file by its bytes, which on Windows can miss one under a
 * user folder like Jörg's. `plugin` is the plugin's name, for what it says
 * when a file can't be read.
 */
export async function bibliographyKeys(paths: readonly string[], plugin: string): Promise<string[] | undefined> {
	if (paths.length === 0) return undefined;
	const keys: string[] = [];
	for (const path of paths) {
		try {
			keys.push(...bibEntries(await readFile(path, 'utf8')).map((entry) => entry.key));
		} catch {
			throw new ExportError(`${plugin} couldn't read the bibliography at ${path}. Check that the file is there and that you can open it.`);
		}
	}
	return keys;
}
