// What differs from one computer to the next: finding pandoc where its
// installer puts it, and a note exported from a folder whose name isn't ASCII,
// as under a user folder like C:\Users\Jörg. Here, and on Windows and macOS in
// CI (.github/workflows/ci.yml), where nobody tries the plugins by hand.
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { bibEntries } from '../src/core/bibliography';
import { lostCitations } from '../src/core/citations';
import { checkArgs, citingArgs, readingArgs } from '../src/core/document';
import { prepare, type Vault } from '../src/core/prepare';
import { pandocFor, runCheck, withFiles } from '../src/pandoc';

function installed(program = 'pandoc'): boolean {
	try {
		execFileSync(program, ['--version']);
		return true;
	} catch {
		return false;
	}
}

const jorg = mkdtempSync(join(tmpdir(), 'Jörg-'));
afterAll(() => rmSync(jorg, { recursive: true, force: true }));
const bib = join(jorg, 'library.bib');
writeFileSync(bib, '@article{marsh2024,\n  author = {Marsh, Mo},\n  title = {The Quiet Archive},\n  year = {2024}\n}\n@article{a,\n  author = {A, Ann},\n  title = {First},\n  year = {2023}\n}\n');
const vault: Vault = {
	resolve: (linkpath) => (linkpath === 'Marsh (2024)' ? { path: 'Literature/Marsh (2024).md', file: join(jorg, 'Marsh (2024).md'), frontmatter: { citekey: 'marsh2024' } } : null),
	parseYaml: () => ({}),
};
const note = 'As [[Marsh (2024)]] and [[a]] show, and [[gone2020]] does not.\n';

/** A plugin's metadata at its simplest: the title, or the note's name. */
const asTitle = (_frontmatter: unknown, title: string | null) => ({ title: title ?? 'note' });

/** `use`, with the temporary folder, where pandoc's files go, under Jörg's. */
async function underJorg<T>(use: () => Promise<T>): Promise<T> {
	const before = { TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP, TMP: process.env.TMP };
	Object.assign(process.env, { TMPDIR: jorg, TEMP: jorg, TMP: jorg });
	try {
		return await use();
	} finally {
		for (const [name, value] of Object.entries(before)) {
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		}
	}
}

describe.skipIf(!installed())('on this computer', () => {
	it('finds pandoc as an export does, and its version', async () => {
		const pandoc = await pandocFor('', jorg);
		expect(pandoc.version).toMatch(/^\d+\.\d+/);
	});

	it.runIf(process.platform === 'darwin')('finds pandoc where the Mac installers put it, with the PATH an app from the Dock gets', async () => {
		const path = process.env.PATH;
		process.env.PATH = '/usr/bin:/bin:/usr/sbin:/sbin';
		try {
			expect((await pandocFor('', jorg)).executable).toMatch(/^\/(usr\/local|opt\/homebrew)\/bin\/pandoc$/);
		} finally {
			process.env.PATH = path;
		}
	});

	it('checks and cites a note from a folder whose name isn’t ASCII, with the keys the plugin read', async () => {
		const pandoc = await pandocFor('', jorg);
		const prepared = prepare(note, vault, { keyProperty: 'citekey', metadata: asTitle });
		const bibliographyKeys = bibEntries(readFileSync(bib, 'utf8')).map((entry) => entry.key);
		const reading = { bibliography: bib, resourcePath: jorg, hardLineBreaks: false };
		const { lost, text } = await underJorg(() =>
			withFiles({ ...prepared, bibliographyKeys }, {}, async (files) => {
				expect(files.checked).toContain('Jörg');
				const report = await runCheck(pandoc, checkArgs({ ...files, ...reading, extra: [], output: files.checked }), prepared.markdown, files.checked);
				const output = join(jorg, 'note.txt');
				await pandoc.run([...readingArgs({ ...files, ...reading }), '--to=plain', '--wrap=none', ...citingArgs({ ...files, csl: null }), `--output=${output}`], prepared.markdown);
				return { lost: lostCitations(report, prepared.linkOf), text: readFileSync(output, 'utf8') };
			}),
		);
		expect(lost).toEqual({ papers: [], unresolved: ['gone2020'] });
		expect(text.replace(/\r\n/g, '\n').split('\n')[0]).toBe('As (Marsh 2024) and (A 2023) show, and gone2020 does not.');
	});

	it.skipIf(!installed('typst'))('makes a PDF through typst with the font from a folder whose name isn’t ASCII', async () => {
		const pandoc = await pandocFor('', jorg);
		const prepared = prepare(note, vault, { keyProperty: 'citekey', metadata: asTitle });
		const output = join(jorg, 'note.pdf');
		await underJorg(() =>
			withFiles(prepared, {}, async (files) => {
				const look = ['--pdf-engine=typst', '--variable=mainfont=Open Sans', `--pdf-engine-opt=--font-path=${files.fonts}`];
				await pandoc.run([...readingArgs({ ...files, bibliography: bib, resourcePath: jorg, hardLineBreaks: false }), ...look, ...citingArgs({ ...files, csl: null }), `--output=${output}`], prepared.markdown);
			}),
		);
		const pdf = readFileSync(output);
		expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
		expect(pdf.toString('latin1')).toMatch(/OpenSans/);
	}, 60000);
});
