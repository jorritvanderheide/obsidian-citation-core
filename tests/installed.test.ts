import { posix, win32 } from 'path';
import { describe, expect, it } from 'vitest';
import { searchPath, findOnPath, OLDEST_PANDOC, pandocAge, pandocExecutable, pandocVersion, tooOldPandoc } from '../src/core/installed';

describe('pandocVersion', () => {
	it('reads the version pandoc prints first, and nothing from other output', () => {
		expect(pandocVersion('pandoc 3.13\nFeatures: +server\n')).toBe('3.13');
		expect(pandocVersion('pandoc.exe 3.6.4\n')).toBe('3.6.4');
		expect(pandocVersion('something else')).toBe('');
	});
});

describe('pandocExecutable', () => {
	it('is the pandoc on the PATH by default, and a path as given, trimmed', () => {
		expect(pandocExecutable('')).toBe('pandoc');
		expect(pandocExecutable('  ')).toBe('pandoc');
		expect(pandocExecutable(' /opt/pandoc/bin/pandoc ')).toBe('/opt/pandoc/bin/pandoc');
		expect(pandocExecutable('"C:\\Program Files\\Pandoc\\pandoc.exe"')).toBe('C:\\Program Files\\Pandoc\\pandoc.exe');
	});
});

describe('pandocAge', () => {
	const version = (v: string) => `pandoc ${v}\nFeatures: +server +lua\nScripting engine: Lua 5.4\n`;

	it('finds the pandoc that tests ran on, and anything newer, fine', () => {
		expect(pandocAge(version('3.13'))).toEqual({ kind: 'fine' });
		expect(pandocAge(version(OLDEST_PANDOC.works))).toEqual({ kind: 'fine' });
		expect(pandocAge(version('4.0'))).toEqual({ kind: 'fine' });
	});

	it('compares numbers, so 3.13 is newer than 3.6.4 and 3.6.10 than 3.6.4', () => {
		expect(pandocAge(version('3.10.2'))).toEqual({ kind: 'fine' });
		expect(pandocAge(version('3.6.10'))).toEqual({ kind: 'fine' });
	});

	it('finds one that loses some citations old', () => {
		expect(pandocAge(version('3.6.3'))).toEqual({ kind: 'old', version: '3.6.3' });
		expect(pandocAge(version('3.1.11.1'))).toEqual({ kind: 'old', version: '3.1.11.1' });
		expect(pandocAge(version('3.1.1'))).toEqual({ kind: 'old', version: '3.1.1' });
	});

	it('finds one without pandoc.json too old, since the filter needs it', () => {
		expect(pandocAge(version('3.1'))).toEqual({ kind: 'too old', version: '3.1' });
		expect(pandocAge(version('3.0.1'))).toEqual({ kind: 'too old', version: '3.0.1' });
	});

	it('finds one that cannot read a note too old', () => {
		expect(pandocAge(version('2.19.2'))).toEqual({ kind: 'too old', version: '2.19.2' });
		expect(pandocAge(version('2.9.2.1'))).toEqual({ kind: 'too old', version: '2.9.2.1' });
	});

	it("reads Windows' pandoc.exe as well", () => {
		expect(pandocAge('pandoc.exe 3.1.3\r\n')).toEqual({ kind: 'old', version: '3.1.3' });
	});

	it('lets a pandoc it cannot read the version of run', () => {
		expect(pandocAge('')).toEqual({ kind: 'fine' });
		expect(pandocAge('something else 2.0\n')).toEqual({ kind: 'fine' });
	});

	it('says how new a pandoc has to be, and where to set another', () => {
		expect(tooOldPandoc('2.9.2.1', 'Settings → Due Credit')).toBe(
			`Your pandoc is version 2.9.2.1, and it needs to be ${OLDEST_PANDOC.works} or later. Update pandoc, or set the full path to a newer one in Settings → Due Credit.`,
		);
	});
});

describe('findOnPath', () => {
	it('finds a program in the first folder that has it', () => {
		const files = new Set(['/usr/local/bin/pandoc', '/usr/bin/pandoc']);
		expect(findOnPath('pandoc', { PATH: '/bin:/usr/local/bin:/usr/bin' }, posix, (file) => files.has(file))).toBe('/usr/local/bin/pandoc');
	});

	it('is null without it, or without a PATH', () => {
		expect(findOnPath('pandoc', { PATH: '/bin' }, posix, () => false)).toBeNull();
	});

	it('looks where macOS installs programs, after the PATH, which an app from the Dock lacks', () => {
		const files = new Set(['/opt/homebrew/bin/pandoc', '/Library/TeX/texbin/xelatex', '/usr/bin/pandoc']);
		const exists = (file: string) => files.has(file);
		expect(findOnPath('pandoc', { PATH: '/usr/bin:/bin' }, posix, exists, 'darwin')).toBe('/usr/bin/pandoc');
		expect(findOnPath('pandoc', { PATH: '/bin' }, posix, exists, 'darwin')).toBe('/opt/homebrew/bin/pandoc');
		expect(findOnPath('xelatex', { PATH: '/bin' }, posix, exists, 'darwin')).toBe('/Library/TeX/texbin/xelatex');
		expect(findOnPath('pandoc', { PATH: '/bin' }, posix, exists, 'linux')).toBeNull();
		expect(findOnPath('pandoc', {}, posix, () => true)).toBeNull();
	});

	it('takes only a .exe or .com on Windows, which Node starts without a shell', () => {
		const files = new Set(['C:\\Tools\\pandoc.cmd', 'C:\\Tools\\pandoc', 'C:\\Program Files\\Pandoc\\pandoc.exe']);
		const env = { Path: 'C:\\Tools;C:\\Program Files\\Pandoc' };
		expect(findOnPath('pandoc', env, win32, (file) => files.has(file))).toBe('C:\\Program Files\\Pandoc\\pandoc.exe');
	});

	it('finds pandoc.exe on the Windows Path, written Path', () => {
		const files = new Set(['C:\\Program Files\\Pandoc\\pandoc.exe']);
		const env = { Path: 'C:\\Windows;C:\\Program Files\\Pandoc', PATHEXT: '.COM;.EXE' };
		expect(findOnPath('pandoc', env, win32, (file) => files.has(file))).toBe('C:\\Program Files\\Pandoc\\pandoc.exe');
	});
});


describe('searchPath', () => {
	it('is the PATH, with the folders macOS installers use after it on a Mac only', () => {
		expect(searchPath({ PATH: '/usr/bin:/bin' }, posix, 'darwin')).toBe('/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin:/Library/TeX/texbin');
		expect(searchPath({ PATH: '/usr/local/bin:/bin' }, posix, 'darwin')).toBe('/usr/local/bin:/bin:/opt/homebrew/bin:/Library/TeX/texbin');
		expect(searchPath({ PATH: '/usr/bin:/bin' }, posix, 'linux')).toBe('/usr/bin:/bin');
	});
});
