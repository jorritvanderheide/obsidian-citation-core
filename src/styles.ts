// The citation styles Zotero has installed, for a settings tab to offer by
// title: Zotero's own list shows titles, and the setting wants a file name.
import { readdir, readFile } from 'fs/promises';
import { join } from 'path';
import { styleTitle } from './core/document';
import { zoteroStyles } from './core/paths';

/** One installed style: the name the citation style setting takes, and its title. */
export interface Style {
	name: string;
	title: string;
}

/**
 * Every style in the styles folder of Zotero's own data folder, by title.
 * None when the folder isn't there, as when Zotero keeps its data elsewhere:
 * the setting still takes a path.
 */
export async function installedStyles(home: string): Promise<Style[]> {
	const folder = zoteroStyles(home);
	let files: string[];
	try {
		files = (await readdir(folder)).filter((file) => file.toLowerCase().endsWith('.csl'));
	} catch {
		return [];
	}
	const styles = await Promise.all(
		files.map(async (file) => {
			const name = file.slice(0, -'.csl'.length);
			try {
				return { name, title: styleTitle(await readFile(join(folder, file), 'utf8')) ?? name };
			} catch {
				return { name, title: name };
			}
		}),
	);
	return styles.sort((a, b) => a.title.localeCompare(b.title));
}
