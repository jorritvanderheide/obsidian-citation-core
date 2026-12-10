// The installed pandoc: which versions work, and finding a program on the
// PATH. Nothing here touches the disk.
import type { PlatformPath } from 'path';

/**
 * The pandoc the tests run against, and the plugins say they're tested with.
 * `flake.nix` pins the same one.
 */
export const TESTED_PANDOC = '3.13';

/**
 * The oldest installed pandoc that works. From `reads` on, pandoc reads
 * `[[…]]` (`wikilinks_title_after_pipe`, from 3.0) and has `pandoc.json`,
 * which the filter needs for the key map and the report (from 3.1.1), and
 * from `works` on, every
 * citation comes out as one: before it, a key with a colon and a link to a
 * heading stay text, and a whole export can come out without its citations.
 * Found by
 * running `tests/pandoc.test.ts` on each release (`scripts/pandoc-floor.sh`),
 * which a change to a filter or to `reading` runs again.
 */
export const OLDEST_PANDOC = { reads: '3.1.1', works: '3.6.4' } as const;

/** How an installed pandoc compares with `OLDEST_PANDOC`, with the version it said. */
export type Age = { kind: 'fine' } | { kind: 'old' | 'too old'; version: string };

/** The version pandoc printed for `--version`, like `3.13`, or empty when the output doesn't start with one. */
export function pandocVersion(output: string): string {
	return /^pandoc(?:\.exe)?[ \t]+(\d+(?:\.\d+)*)/.exec(output.trimStart())?.[1] ?? '';
}

/**
 * How old the pandoc is that printed `output` for `--version`. Output that
 * doesn't start with a version counts as fine, so a pandoc that words it
 * differently still runs, and says itself what it can't do.
 */
export function pandocAge(output: string): Age {
	const version = pandocVersion(output);
	if (version === '') return { kind: 'fine' };
	if (older(version, OLDEST_PANDOC.reads)) return { kind: 'too old', version };
	if (older(version, OLDEST_PANDOC.works)) return { kind: 'old', version };
	return { kind: 'fine' };
}

/** Whether version `a` comes before `b`, part by part as numbers, so 3.13 is after 3.6.4. */
function older(a: string, b: string): boolean {
	const x = a.split('.').map(Number);
	const y = b.split('.').map(Number);
	for (let i = 0; i < Math.max(x.length, y.length); i++) {
		const d = (x[i] ?? 0) - (y[i] ?? 0);
		if (d !== 0) return d < 0;
	}
	return false;
}

/** What to say when an installed pandoc is too old to read a note. `settings` says where pandoc's path is set. */
export function tooOldPandoc(version: string, settings: string): string {
	return `Your pandoc is version ${version}, and it needs to be ${OLDEST_PANDOC.works} or later. Update pandoc, or set the full path to a newer one in ${settings}.`;
}

/** What to say, on every run, when an installed pandoc runs but loses some citations. */
export function oldPandoc(version: string): string {
	return `Your pandoc is version ${version}, which turns some citations into plain text. Update it to ${OLDEST_PANDOC.works} or later.`;
}

/** The **Pandoc** setting's default: the pandoc on the PATH. */
export const DEFAULT_PANDOC = 'pandoc';

/** The pandoc the **Pandoc** setting names: a path as given, trimmed, or `pandoc`, to find, when it's empty. */
export function pandocExecutable(setting: string): string {
	// Without the quotes Windows' Copy as path puts around it.
	return setting.trim().replace(/^"(.*)"$/, '$1').trim() || DEFAULT_PANDOC;
}

/**
 * Where macOS puts programs that an app started from the Dock doesn't see on
 * its PATH: pandoc's installer and Homebrew on Intel, Homebrew on Apple
 * silicon, and MacTeX's xelatex. A shell sees them, so a Mac user who has
 * installed pandoc would otherwise be told it isn't there.
 */
const MAC_FOLDERS = ['/usr/local/bin', '/opt/homebrew/bin', '/Library/TeX/texbin'];

/**
 * The folders to look for a program in: the PATH's, and on macOS (`platform`
 * is `darwin`) the folders its installers use, after them. A program pandoc
 * runs, like xelatex, and the programs that one runs, are found in the same
 * folders when pandoc gets these as its PATH (`searchPath`).
 */
export function programFolders(env: Record<string, string | undefined>, path: PlatformPath, platform = ''): string[] {
	const dirs = (env.PATH ?? env.Path ?? '').split(path.delimiter).filter((dir) => dir !== '');
	if (platform === 'darwin') dirs.push(...MAC_FOLDERS.filter((dir) => !dirs.includes(dir)));
	return dirs;
}

/** The PATH to run pandoc with: `programFolders`, joined. */
export function searchPath(env: Record<string, string | undefined>, path: PlatformPath, platform = ''): string {
	return programFolders(env, path, platform).join(path.delimiter);
}

/**
 * Where a program called `name` is, as a shell finds it on the PATH, or null.
 * On Windows only `.exe` and `.com`, the programs Node starts without a
 * shell: a `pandoc.cmd` or `.bat` earlier on the PATH would win, and then not
 * start. macOS (`platform` is `darwin`) also looks in the folders its
 * installers use, after the PATH. `exists` says whether a file, not a folder,
 * is there.
 */
export function findOnPath(name: string, env: Record<string, string | undefined>, path: PlatformPath, exists: (file: string) => boolean, platform = ''): string | null {
	const windows = path.sep === '\\';
	const dirs = programFolders(env, path, platform);
	const extensions = windows ? ['.exe', '.com'] : [''];
	for (const dir of dirs) {
		for (const ext of extensions) {
			const file = path.join(dir, name + ext);
			if (exists(file)) return file;
		}
	}
	return null;
}
