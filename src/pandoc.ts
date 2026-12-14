// Running the pandoc you installed.
import { execFile, spawn } from 'child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { statSync } from 'fs';
import path, { basename, join } from 'path';
import afterCiteproc from '../pandoc/after-citeproc.lua';
import obsidian from '../pandoc/obsidian.lua';
import citations from '../pandoc/wikilink-citations.lua';
import bold from '../fonts/OpenSans-Bold.ttf';
import boldItalic from '../fonts/OpenSans-BoldItalic.ttf';
import italic from '../fonts/OpenSans-Italic.ttf';
import regular from '../fonts/OpenSans-Regular.ttf';
import { readLostReport, reportIn, type LostReport } from './core/citations';
import { pandocFailure, withCitationKeys } from './core/document';
import { DEFAULT_PANDOC, findOnPath, oldPandoc, pandocAge, pandocExecutable, pandocVersion, searchPath, tooOldPandoc } from './core/installed';

/** A failure already written as a sentence for the person reading it. */
export class ExportError extends Error {}

/**
 * What a notice says when a command fails. An `ExportError` was written to be
 * read, and says what happened and what to do, so it is shown as it is.
 * Anything else is something nobody wrote a sentence for, so it is said to be
 * a bug, with what it was at the end. `plugin` is the plugin's name.
 */
export function failureMessage(error: unknown, plugin: string): string {
	if (error instanceof ExportError) return error.message;
	const message = error instanceof Error ? error.message : String(error);
	return `${plugin} ran into something it didn't expect. This is a bug. Please open an issue, and say what you were doing. (${message})`;
}

/**
 * What pandoc runs with: this process's environment, and on macOS a PATH with
 * the folders its installers use, which an app started from the Dock lacks,
 * so pandoc finds xelatex or typst, and xelatex the programs it runs. Only
 * there: on Windows, PATH's spelling varies, and nothing is missing from it.
 */
function programEnv(): NodeJS.ProcessEnv {
	return process.platform === 'darwin' ? { ...process.env, PATH: searchPath(process.env, path, process.platform) } : process.env;
}

/** Where pandoc's path is set, when the plugin doesn't say. */
const SETTINGS = "the plugin's settings";

/** What to say when pandoc stops and prints nothing: `code` is its exit code, null when it has none. */
const stopped = (code: number | null) =>
	code === null
		? 'Pandoc stopped before it finished, without saying why. Try again, and if it keeps happening, please open an issue.'
		: `Pandoc stopped without saying why (exit code ${code}). Try again, and if it keeps happening, please open an issue.`;

/** Where `withFiles` put the files every plugin's run needs. */
export interface CoreFiles {
	/** The temporary folder, for a file a plugin's run writes, gone afterwards. */
	folder: string;
	obsidian: string;
	filter: string;
	afterCiteproc: string;
	/** The folder holding Open Sans. Not there when `withFiles` was asked for `fonts: false`. */
	fonts: string;
	metadata: string;
	/** Where the check's JSON goes (`checkArgs`, `runCheck`). */
	checked: string;
}

/**
 * Call `use` with the shared filters, Open Sans, the metadata and the
 * plugin's `own` files on disk, and clean up afterwards.
 *
 * Pandoc takes all of them as paths. A plugin ships as one `main.js`, so the
 * filters are bundled into it as text, and the font as bytes, and written out
 * for each run. The metadata is JSON, which pandoc reads as the YAML it is,
 * with the linked notes' citation keys in it for the filter, and the
 * bibliographies' keys when the plugin read them (`withCitationKeys`).
 * `own` is the plugin's files by file name, like a template or a filter of
 * its own, each put in `folder` under that name and handed back by it. A
 * name is a plain file name, and not one of the core's: `CoreFiles`' keys and
 * `obsidian.lua`, `wikilink-citations.lua`, `after-citeproc.lua`, `fonts`,
 * `metadata.json` and `checked.json`.
 *
 * Open Sans is for a PDF, and about 600 KB. A run that makes no PDF, like one
 * a plugin makes often for words to show in a note, can leave it out with
 * `fonts: false`: `files.fonts` is then a folder that isn't there.
 */
export async function withFiles<Name extends string, T>(
	prepared: { metadata: Record<string, unknown>; citationKeys: Record<string, string>; bibliographyKeys?: string[] },
	own: Record<Name, string>,
	use: (files: CoreFiles & Record<Name, string>) => Promise<T>,
	options: { fonts?: boolean } = {},
): Promise<T> {
	const dir = await mkdtemp(join(tmpdir(), 'obsidian-citation-core-'));
	try {
		const files: CoreFiles = {
			folder: dir,
			obsidian: join(dir, 'obsidian.lua'),
			filter: join(dir, 'wikilink-citations.lua'),
			afterCiteproc: join(dir, 'after-citeproc.lua'),
			fonts: join(dir, 'fonts'),
			metadata: join(dir, 'metadata.json'),
			checked: join(dir, 'checked.json'),
		};
		await writeFile(files.obsidian, obsidian);
		await writeFile(files.filter, citations);
		await writeFile(files.afterCiteproc, afterCiteproc);
		if (options.fonts !== false) {
			await mkdir(files.fonts);
			await writeFile(join(files.fonts, 'OpenSans-Regular.ttf'), regular);
			await writeFile(join(files.fonts, 'OpenSans-Italic.ttf'), italic);
			await writeFile(join(files.fonts, 'OpenSans-Bold.ttf'), bold);
			await writeFile(join(files.fonts, 'OpenSans-BoldItalic.ttf'), boldItalic);
		}
		await writeFile(files.metadata, JSON.stringify(withCitationKeys(prepared.metadata, prepared.citationKeys, prepared.bibliographyKeys)));
		const paths = {} as Record<Name, string>;
		const taken = new Set<string>([...Object.keys(files), ...Object.values<string>({ ...files }).map((path) => basename(path))]);
		for (const name of Object.keys(own) as Name[]) {
			// A plain file name of its own: one of the core's would replace a
			// filter or the metadata, and a path could leave the folder.
			if (name === '' || /[/\\]/.test(name) || name === '.' || name === '..' || taken.has(name)) {
				throw new ExportError(`A plugin asked for a file called "${name}" next to pandoc's own, which it can't have. This is a bug. Please open an issue.`);
			}
			paths[name] = join(dir, name);
			await writeFile(paths[name], own[name]);
		}
		return await use({ ...files, ...paths });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

/** The pandoc you installed, to run. */
export interface Pandoc {
	/** The program that runs, as found or as the setting names it. */
	readonly executable: string;
	/** The version it says it is, like `3.13`, or empty when it says nothing that reads as one. */
	readonly version: string;
	/** Run pandoc on `input`, the note, on stdin. Resolves to what it warned about, if anything. */
	run(args: string[], input: string): Promise<string>;
	/** What pandoc makes of arguments: where it would write, then what it would read, from `--dump-args`. */
	dumpArgs(args: string[]): Promise<string>;
	/**
	 * What to tell the person about this pandoc before it runs, as a notice,
	 * when there's something: an installed one old enough to lose citations
	 * (`oldPandoc`). `pandocFor` gives it every time, so every run can say it.
	 */
	readonly notice?: string;
}

/**
 * What an installed pandoc prints for `--version`, run in `cwd`. Empty when
 * it prints nothing or fails some other way than not being there, so the
 * run says what is wrong. `settings` is as for `installedPandoc`.
 */
export function installedVersion(executable: string, cwd: string, settings = SETTINGS): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(executable, ['--version'], { cwd, env: programEnv() }, (error: (Error & { code?: unknown }) | null, stdout: string) => {
			if (error !== null && typeof error.code === 'string') reject(unstarted(executable, settings, error.code));
			else resolve(error === null ? stdout : '');
		});
	});
}

/**
 * What to say when there's no pandoc at `executable`: where to find it, when
 * it's the default and none was found, or to check the path you set. It
 * doesn't say pandoc isn't installed: an app can miss a pandoc that is.
 */
const missingPandoc = (executable: string, settings: string) =>
	new ExportError(
		executable === DEFAULT_PANDOC
			? `Couldn't find pandoc. If you installed it, set the full path to it in ${settings}. If not, install it from pandoc.org/installing and restart Obsidian. On a computer where you can't install programs, download pandoc's zip file, unpack it, and set the full path to the pandoc program in it.`
			: `Couldn't find pandoc at "${executable}". Check the path in ${settings}, or set it back to "pandoc".`,
	);

/**
 * What to say when pandoc didn't start: `code` is Node's, a word where a
 * pandoc that ran and failed has a number. Not there at all is
 * `missingPandoc`. Anything else is most often a folder named where the
 * program should be, as when someone unpacks pandoc's zip file and names
 * the folder.
 */
function unstarted(executable: string, settings: string, code: string): ExportError {
	if (code === 'ENOENT') return missingPandoc(executable, settings);
	let folder = false;
	try {
		folder = statSync(executable).isDirectory();
	} catch {
		// Not there to look at: said as the code says.
	}
	if (folder) return new ExportError(`Couldn't run pandoc at "${executable}". Check the path in ${settings}: it should be the pandoc program, not the folder it's in. (${code})`);
	return new ExportError(`Couldn't run pandoc at "${executable}". Check the path in ${settings}: it should be the pandoc program itself, like pandoc.exe on Windows, and one you're allowed to run. (${code})`);
}

/** Whether a file, not a folder, is at `path`: what `findOnPath` needs to know. */
export function isFile(path: string): boolean {
	try {
		return statSync(path).isFile();
	} catch {
		return false;
	}
}

/**
 * An installed pandoc, run in `cwd`, the vault. `settings` says where pandoc's
 * path is set, in the plugin that runs it, for the message when it isn't there.
 */
export function installedPandoc(executable: string, cwd: string, settings = SETTINGS): Omit<Pandoc, 'executable' | 'version'> {
	return {
		dumpArgs: (args) =>
			new Promise((resolve, reject) => {
				execFile(executable, ['--dump-args', ...args], { cwd, env: programEnv() }, (error: (Error & { code?: unknown }) | null, stdout: string, stderr: string) => {
					if (error === null) resolve(stdout);
					else if (typeof error.code === 'string') reject(unstarted(executable, settings, error.code));
					else reject(new ExportError(`Pandoc can't use your Pandoc arguments. It said: ${stderr.trim() || error.message}`));
				});
			}),
		run: (args, input) =>
			new Promise((resolve, reject) => {
				const child = spawn(executable, args, { cwd, env: programEnv() });
				let stderr = '';
				child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
				// A pandoc that exits before reading all of stdin closes the pipe on us,
				// and why it exited is in stderr, which `close` reports.
				child.stdin.on('error', () => {});
				child.on('error', (error: NodeJS.ErrnoException) => reject(typeof error.code === 'string' ? unstarted(executable, settings, error.code) : error));
				child.on('close', (code) => {
					if (code === 0) resolve(stderr.trim());
					else reject(new ExportError(pandocFailure(stderr) || stopped(code)));
				});
				child.stdin.end(input);
			}),
	};
}

/**
 * The pandoc the **Pandoc** setting names, asked its version first
 * (`pandocAge`). One too old to read a note is refused with `tooOldPandoc`.
 * One that runs but loses some citations runs, and comes with `oldPandoc` as
 * its `notice`, every time: a warning said once a session is used up by
 * whatever asks first. `settings` says where pandoc's
 * path is set, for the messages.
 */
export async function pandocFor(setting: string, vault: string, settings = SETTINGS): Promise<Pandoc> {
	const named = pandocExecutable(setting);
	// The default is found where a shell would find it, and where macOS's
	// installers put it, which an app from the Dock doesn't see.
	const executable = named === DEFAULT_PANDOC ? (findOnPath(DEFAULT_PANDOC, process.env, path, isFile, process.platform) ?? DEFAULT_PANDOC) : named;
	const said = await installedVersion(executable, vault, settings);
	const pandoc = { ...installedPandoc(executable, vault, settings), executable, version: pandocVersion(said) };
	const age = pandocAge(said);
	if (age.kind === 'too old') throw new ExportError(tooOldPandoc(age.version, settings));
	return age.kind === 'fine' ? pandoc : { ...pandoc, notice: oldPandoc(age.version) };
}

/**
 * Run the check before a run, `args` from `checkArgs`, on `markdown`, the
 * prepared note, and read the filter's report from `checked`, the JSON those
 * arguments have pandoc write.
 */
export async function runCheck(pandoc: Pick<Pandoc, 'run'>, args: string[], markdown: string, checked: string): Promise<LostReport> {
	await pandoc.run(args, markdown);
	let report: string | null = null;
	try {
		report = reportIn(await readFile(checked, 'utf8'));
	} catch {
		// No output at all: said below, as no report.
	}
	if (report === null) {
		throw new ExportError("The check for lost citations ran, but pandoc wrote no report, so it can't say which citations would be lost. This is a bug. Please open an issue.");
	}
	// A report in the wrong shape is a bug in the filter, said in its own words,
	// and an `ExportError`, so a plugin shows it as written.
	try {
		return readLostReport(report);
	} catch (error) {
		throw new ExportError(error instanceof Error ? error.message : String(error));
	}
}
