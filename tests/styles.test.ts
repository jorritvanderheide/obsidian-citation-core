import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { installedStyles } from '../src/styles';

const home = mkdtempSync(join(tmpdir(), 'styles-test-'));
afterAll(() => rmSync(home, { recursive: true, force: true }));

describe('installedStyles', () => {
	it('lists the styles in Zotero’s styles folder by title, with the name the setting takes', async () => {
		const folder = join(home, 'Zotero', 'styles');
		mkdirSync(folder, { recursive: true });
		writeFileSync(join(folder, 'apa.csl'), '<style><info><title>American Psychological Association 7th edition</title></info></style>');
		writeFileSync(join(folder, 'ieee.csl'), '<style><info><title>IEEE</title></info></style>');
		writeFileSync(join(folder, 'untitled.csl'), '<style/>');
		writeFileSync(join(folder, 'notes.txt'), 'not a style');
		expect(await installedStyles(home)).toEqual([
			{ name: 'apa', title: 'American Psychological Association 7th edition' },
			{ name: 'ieee', title: 'IEEE' },
			{ name: 'untitled', title: 'untitled' },
		]);
	});

	it('lists none when Zotero has no styles folder there', async () => {
		expect(await installedStyles(join(home, 'nobody'))).toEqual([]);
	});
});
