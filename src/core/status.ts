// What a settings tab says under a setting about what it found outside the
// plugin: pandoc, the bibliography, the citation style and the notes' key
// property. Each is the line the tab adds to the setting's description, with
// the space before it, or empty when there's nothing to say, and a warning
// starts with ⚠. The tab does the looking, and passes in what it found, or
// the functions to look with, so every plugin says the same.

import { basename } from 'path';
import { bibEntries } from './bibliography';
import { propertyKey } from './citations';
import { isBibFile, missingBibliography, notBibFile, stylePath, zoteroStyles } from './paths';

/**
 * Which pandoc runs and its version, or what's wrong: the setting a stranger
 * most often gets wrong. `found` is what `pandocFor` gave, or what it threw,
 * whose message is written to be read.
 */
export function pandocStatus(found: { executable: string; version: string; notice?: string } | { error: unknown }): string {
	if ('error' in found) return ` ⚠ ${found.error instanceof Error ? found.error.message : String(found.error)}`;
	return ` Found pandoc${found.version ? ` ${found.version}` : ''} at ${found.executable}.${found.notice ? ` ⚠ ${found.notice}` : ''}`;
}

/**
 * What's wrong with the bibliography at `file`, the setting's, or how many
 * works it holds, so you know it's the right one. `plugin` is the plugin's
 * name, and `doing` what it does without citations, for `missingBibliography`.
 * `exists` and `read` look on disk, and `read` is only asked about a `.bib`
 * that's there. Ask only when the setting is set: an empty one is no
 * bibliography, with nothing to say, and `file` would be the vault's folder.
 */
export async function bibliographyStatus(
	file: string,
	plugin: string,
	doing: 'export' | 'publish' | 'present',
	exists: (path: string) => boolean,
	read: (path: string) => Promise<string>,
): Promise<string> {
	if (!isBibFile(file)) return ` ⚠ ${notBibFile(basename(file), plugin, true)}`;
	if (!exists(file)) return ` ⚠ ${missingBibliography(file, doing)}`;
	let works: number;
	try {
		works = bibEntries(await read(file)).length;
	} catch {
		return ` ⚠ ${plugin} couldn't read ${file}. Check that you can open it.`;
	}
	return works === 0 ? ` ⚠ There's nothing to cite in ${file} yet.` : ` Found ${works} ${works === 1 ? 'work' : 'works'} in it.`;
}

/**
 * What's wrong with the citation style the setting names, `value`, or, when
 * it names none, that Zotero has no styles to offer. That is said plainly,
 * without a warning: pandoc's own style is a fine answer, and needs none.
 * `installed` is whether Zotero has any (`installedStyles`), and `exists`
 * looks on disk.
 */
export function styleStatus(value: string, vault: string, home: string, installed: boolean, exists: (path: string) => boolean): string {
	if (value === '') return installed ? '' : ` Zotero's styles folder, ${zoteroStyles(home)}, has no styles. Install a style in Zotero, or choose Another .csl file… to pick one.`;
	const file = stylePath(value, vault, home);
	return exists(file) ? '' : ` ⚠ There's no citation style at ${file}.`;
}

/**
 * That no note in the vault has the citation key property, or nothing when
 * one does, or the setting is empty. Without it a link to a paper note cites
 * only by the note's name, so the setting is likely to be misspelled, or the
 * notes from somewhere that writes a property of its own. Said without a
 * warning: naming paper notes for their keys works without the property, and
 * someone who does is not doing it wrong.
 */
export function keyPropertyStatus(frontmatters: readonly unknown[], property: string): string {
	if (property === '' || frontmatters.some((frontmatter) => propertyKey(frontmatter, property) !== null)) return '';
	return ` No note in your vault has a ${property} property, so a link to a paper note only becomes a citation when the note is named for its key, and a key Better BibTeX changes isn't caught by the check for lost citations.`;
}
