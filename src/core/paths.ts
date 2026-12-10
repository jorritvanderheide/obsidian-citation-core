// Paths, as strings. Nothing here touches the disk.
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'path';

/** `~` and `~/…` as the home folder, the way a shell reads them. */
export function expandHome(path: string, home: string): string {
	if (path === '~') return home;
	if (path.startsWith('~/')) return join(home, path.slice(2));
	return path;
}

/**
 * Where a file a setting names is on disk, the bibliography or the Word
 * template: a path relative to the vault inside it, or an absolute one, or one
 * starting with `~`, outside it. Better BibTeX often keeps its auto-export in
 * a folder of its own, and a university its template on a shared drive.
 */
export function settingPath(value: string, vault: string, home: string): string {
	const path = expandHome(value, home);
	return isAbsolute(path) ? path : join(vault, path);
}

/**
 * The bibliographies a setting names, one on each line, each where
 * `settingPath` puts it. A blank line names none, so a setting with one path
 * reads as it always has.
 */
export function bibliographyPaths(value: string, vault: string, home: string): string[] {
	return value
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => settingPath(line, vault, home));
}

/**
 * Where a citation style is: a path as given, or a bare name looked up among
 * the styles Zotero has installed, so `apa` works as well as a full path. One
 * place to manage them: Zotero ships a set and installs more under Settings >
 * Cite.
 */
export function cslPath(value: string, styles: string): string {
	if (/[/\\]/.test(value)) return value;
	return join(styles, `${value.replace(/\.csl$/i, '')}.csl`);
}

/**
 * Where the citation style a setting names is, a bare name looked up in the
 * styles folder of Zotero's own data folder. A Zotero whose data was moved
 * keeps them elsewhere, and its styles are named by path (`missingStyle`).
 */
export function stylePath(value: string, home: string): string {
	return cslPath(expandHome(value, home), join(home, 'Zotero', 'styles'));
}

/**
 * Where the citation style a note's `csl` property names is: a bare name
 * among the styles Zotero has installed, as for the setting, and a path from
 * the vault, as a Word template's is, so `Styles/journal.csl` works.
 */
export function noteStylePath(value: string, vault: string, home: string): string {
	return /[/\\]/.test(value) ? settingPath(value, vault, home) : stylePath(value, home);
}

/** What to say when the file a note's property names isn't there: its `csl` or its `reference-doc`. */
export function missingNoteFile(property: 'csl' | 'reference-doc', path: string, setting: string): string {
	const what = property === 'csl' ? 'citation style' : 'Word template';
	return `This note's ${property} property asks for a ${what} at ${path}, and there's no file there. Fix the property, or take it out to use the ${setting} setting.`;
}

/** What to say when the bibliography a setting names isn't there. */
export function missingBibliography(path: string, doing: 'export' | 'publish' | 'present'): string {
	return `There's no bibliography at ${path}. Point the Bibliography setting at your Better BibTeX export, or clear it to ${doing} without citations.`;
}

/** What to say when the citation style a setting names isn't there. */
export function missingStyle(path: string): string {
	return `There's no citation style at ${path}. Use the name of a style Zotero has installed, such as apa, or, if Zotero keeps its data somewhere else, the path to the .csl file.`;
}

/** Whether `path` is inside `folder`, on disk. `..draft.md` is a name, not a way out. */
export function within(folder: string, path: string): boolean {
	const rel = relative(folder, path);
	return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/**
 * Whether a file picked in the save dialog is inside the vault, however either
 * is reached. The path as picked catches a folder in the vault that is a
 * symlink to somewhere else, and the real path a vault opened through a
 * symlink, or a file outside it that is a symlink to a note. `realpath` throws
 * for a path that does not exist, and a new file's folder is resolved instead.
 */
export function insideVault(vault: string, output: string, realpath: (path: string) => string): boolean {
	let real: string;
	try {
		real = realpath(output);
	} catch {
		real = join(realpath(dirname(output)), basename(output));
	}
	const vaults = [vault, realpath(vault)];
	return [output, real].some((path) => vaults.some((folder) => within(folder, path)));
}

/**
 * The path with the format's extension, unless it ends in it already. Pandoc
 * picks the format from the extension, and without one makes HTML, so a name
 * typed over the dialog's without it would be the wrong kind of file.
 */
export function withExtension(path: string, extension: string): string {
	return extname(path).toLowerCase() === `.${extension}` ? path : `${path}.${extension}`;
}

/** Whether a vault path is inside a vault folder. */
export function inFolder(path: string, folder: string): boolean {
	return path.startsWith(`${folder.replace(/\/+$/, '')}/`);
}
