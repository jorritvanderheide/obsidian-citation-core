// Paths, as strings. Nothing here touches the disk.
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'path';
import { SCHEME } from './embeds';

/** `~`, `~/…` and, as on Windows, `~\\…` as the home folder, the way a shell reads them. */
export function expandHome(path: string, home: string): string {
	if (path === '~') return home;
	if (path.startsWith('~/') || path.startsWith('~\\')) return join(home, path.slice(2));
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
 * Where the citation style a setting or a note names is: a bare name looked up
 * in the styles folder of Zotero's own data folder, and a path from the vault,
 * as `settingPath` reads one, so `Styles/journal.csl` works. A Zotero whose
 * data was moved keeps its styles elsewhere, and they are named by path
 * (`missingStyle`). A web address stays as written, so a message about it
 * names what was set.
 */
export function stylePath(value: string, vault: string, home: string): string {
	if (SCHEME.test(value)) return value;
	return /[/\\]/.test(value) ? settingPath(value, vault, home) : cslPath(value, zoteroStyles(home));
}

/** The styles folder in Zotero's own data folder, where it keeps the styles it installs. */
export function zoteroStyles(home: string): string {
	return join(home, 'Zotero', 'styles');
}

/**
 * Whether a file is a `.bib`, by its extension, as the filter's `read_bib`
 * tells: `.bib` or `.bibtex`. The filter reads keys from no other kind, so a
 * link to a paper in one would come out as plain text.
 */
export function isBibFile(path: string): boolean {
	return /\.(bib|bibtex)$/i.test(path);
}

/**
 * What to say when the bibliography isn't a `.bib` file. `plugin` is the
 * plugin's name. A settings tab says it under the setting itself, so it points
 * at "it" (`inSettings`); anywhere else it names the setting.
 */
export function notBibFile(name: string, plugin: string, inSettings = false): string {
	const point = inSettings ? 'it' : `Settings → ${plugin} → Bibliography`;
	return `${plugin} reads a .bib file, and ${name} isn't one, so no link would become a citation. Point ${point} at Better BibTeX's .bib export.`;
}

/** What to say when the bibliography a setting names isn't there. */
export function missingBibliography(path: string, doing: 'export' | 'publish' | 'present'): string {
	return `There's no bibliography at ${path}. Point the Bibliography setting at your Better BibTeX export, or clear it to ${doing} without citations.`;
}

/**
 * What to say when the citation style the setting names isn't there, as when
 * it was removed in Zotero, or the file picked for it was moved. `settings` says where the setting is, like
 * "Settings → In the Open".
 */
export function missingStyle(path: string, settings: string): string {
	return `There's no citation style at ${path}. Choose another under ${settings} → Citation style, or pick the file again with Another .csl file….`;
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

/**
 * The choice in the style list that asks for a `.csl` file of your own. Not a
 * style: a plugin opens a file dialog when it's picked, and stores the file
 * chosen. `<` and `>` can't be in a file name on Windows, so no style is
 * called this.
 */
export const ANOTHER_STYLE = '<another .csl file>';

/**
 * The choices under Citation style, by the value the setting stores: pandoc's
 * own style for none, then each style Zotero has installed, by the title Zotero
 * shows, sorted. A style set before that isn't among them, like the path to a
 * .csl file, stays a choice, by what it is, so opening the list loses nothing.
 * Last, `ANOTHER_STYLE`, for a file Zotero doesn't have, or a Zotero that keeps
 * its styles somewhere else.
 */
export function styleChoices(installed: readonly { name: string; title: string }[], current: string): Record<string, string> {
	const choices: Record<string, string> = { '': 'Chicago author-date (pandoc’s own)' };
	for (const style of [...installed].sort((a, b) => a.title.localeCompare(b.title))) choices[style.name] = style.title;
	if (!(current in choices)) choices[current] = current;
	choices[ANOTHER_STYLE] = 'Another .csl file…';
	return choices;
}
