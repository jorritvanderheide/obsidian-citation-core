import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { isBibFile, settingPath, cslPath, stylePath, missingBibliography, missingStyle, notBibFile, expandHome, insideVault, withExtension, within, styleChoices, ANOTHER_STYLE } from '../src/core/paths';

describe('expandHome', () => {
	it('reads ~\\ as the home folder, as Windows writes it', () => {
		expect(expandHome('~\\Zotero\\library.bib', '/home/ann')).toBe(join('/home/ann', 'Zotero\\library.bib'));
	});

	it('reads ~ as the home folder, and nothing else', () => {
		expect(expandHome('~', '/home/a')).toBe('/home/a');
		expect(expandHome('~/Documents', '/home/a')).toBe('/home/a/Documents');
		expect(expandHome('/srv/~x', '/home/a')).toBe('/srv/~x');
	});
});

describe('settingPath', () => {
	it('reads a relative path in the vault, and an absolute or ~ one outside it', () => {
		expect(settingPath('Literature/library.bib', '/v', '/home/a')).toBe('/v/Literature/library.bib');
		expect(settingPath('/srv/zotero/library.bib', '/v', '/home/a')).toBe('/srv/zotero/library.bib');
		expect(settingPath('~/Zotero/library.bib', '/v', '/home/a')).toBe('/home/a/Zotero/library.bib');
	});
});

describe('cslPath', () => {
	it('looks a bare name up among the styles', () => {
		expect(cslPath('apa', '/z/styles')).toBe('/z/styles/apa.csl');
		expect(cslPath('apa.csl', '/z/styles')).toBe('/z/styles/apa.csl');
	});

	it('takes a path as given', () => {
		expect(cslPath('/styles/mine.csl', '/z/styles')).toBe('/styles/mine.csl');
	});
});

describe('stylePath', () => {
	it("looks a bare name up in Zotero's styles, and takes a path from home as given", () => {
		expect(stylePath('apa', '/vault', '/home/a')).toBe('/home/a/Zotero/styles/apa.csl');
		expect(stylePath('~/styles/mine.csl', '/vault', '/home/a')).toBe('/home/a/styles/mine.csl');
		expect(stylePath('/styles/mine.csl', '/vault', '/home/a')).toBe('/styles/mine.csl');
	});

	// Not from Obsidian's working folder, which pandoc would otherwise look in.
	it('reads a path from the vault', () => {
		expect(stylePath('Styles/journal.csl', '/vault', '/home/a')).toBe('/vault/Styles/journal.csl');
	});

	// So a message about it names what was set.
	it('leaves a web address as written', () => {
		expect(stylePath('https://www.zotero.org/styles/apa', '/vault', '/home/a')).toBe('https://www.zotero.org/styles/apa');
		expect(stylePath('file:///styles/apa.csl', '/vault', '/home/a')).toBe('file:///styles/apa.csl');
	});
});

describe('notBibFile', () => {
	it('names the setting, or points at it from under it', () => {
		expect(notBibFile('refs.json', 'Due Credit')).toBe(
			"Due Credit reads a .bib file, and refs.json isn't one, so no link would become a citation. Point Settings → Due Credit → Bibliography at Better BibTeX's .bib export.",
		);
		expect(notBibFile('refs.json', 'Take the Floor', true)).toBe(
			"Take the Floor reads a .bib file, and refs.json isn't one, so no link would become a citation. Point it at Better BibTeX's .bib export.",
		);
	});
});

describe("what to say about a file that isn't there", () => {
	it('says where it looked, and what to do, for exporting or publishing', () => {
		expect(missingBibliography('/v/library.bib', 'export')).toBe("There's no bibliography at /v/library.bib. Point the Bibliography setting at your Better BibTeX export, or clear it to export without citations.");
		expect(missingBibliography('/v/library.bib', 'publish')).toContain('clear it to publish without citations');
	});

	it('says where to pick another style', () => {
		expect(missingStyle('/home/a/Zotero/styles/apa.csl', 'Settings → In the Open')).toBe("There's no citation style at /home/a/Zotero/styles/apa.csl. Choose another under Settings → In the Open → Citation style, or pick the file again with Another .csl file….");
	});
});

describe('within', () => {
	it('is true only strictly inside the folder', () => {
		expect(within('/vault', '/vault/Notes/a.md')).toBe(true);
		expect(within('/vault', '/vault')).toBe(false);
		expect(within('/vault', '/vault-2/a.md')).toBe(false);
		expect(within('/vault', '/home/a/Documents/a.md')).toBe(false);
	});

	it('reads a name that starts with .. as a name', () => {
		expect(within('/vault', '/vault/..draft.md')).toBe(true);
		expect(within('/vault', '/vault/..archive/a.md')).toBe(true);
		expect(within('/vault', '/vault/../a.md')).toBe(false);
	});
});

describe('insideVault', () => {
	// A stand-in for the disk: what each path resolves to, and nothing else exists.
	const real: Record<string, string> = {
		'/data/vault': '/data/vault',
		'/home/a/vault': '/data/vault',
		'/data/vault/Drafts': '/elsewhere/drafts',
		'/home/a/Out': '/home/a/Out',
		'/home/a/Out/link.md': '/data/vault/Note.md',
	};
	const realpath = (path: string) => {
		const resolved = real[path];
		if (resolved === undefined) throw new Error(`ENOENT: ${path}`);
		return resolved;
	};

	it('finds a vault opened through a symlink', () => {
		expect(insideVault('/home/a/vault', '/data/vault/new.md', realpath)).toBe(true);
	});

	it('finds a folder in the vault that is a symlink out of it', () => {
		expect(insideVault('/data/vault', '/data/vault/Drafts/Chapter.md', realpath)).toBe(true);
	});

	it('finds a file outside that is a symlink to a note', () => {
		expect(insideVault('/data/vault', '/home/a/Out/link.md', realpath)).toBe(true);
	});

	it('lets a new file outside the vault through', () => {
		expect(insideVault('/data/vault', '/home/a/Out/new.md', realpath)).toBe(false);
	});
});

describe('withExtension', () => {
	it('adds the extension when the name does not end in it', () => {
		expect(withExtension('/out/Chapter', 'docx')).toBe('/out/Chapter.docx');
		expect(withExtension('/out/notes.txt', 'docx')).toBe('/out/notes.txt.docx');
		expect(withExtension('/out/v1.2', 'pdf')).toBe('/out/v1.2.pdf');
	});

	it('leaves a name that ends in it, in any case', () => {
		expect(withExtension('/out/Chapter.docx', 'docx')).toBe('/out/Chapter.docx');
		expect(withExtension('/out/Chapter.PDF', 'pdf')).toBe('/out/Chapter.PDF');
	});
});

describe('isBibFile', () => {
	it('is a .bib or .bibtex, whatever its case, as the filter reads them', () => {
		expect(['lib.bib', 'LIB.BIB', 'x.bibtex'].map(isBibFile)).toEqual([true, true, true]);
		expect(['lib.json', 'lib.yaml', 'bib'].map(isBibFile)).toEqual([false, false, false]);
	});
});

describe('styleChoices', () => {
	const installed = [
		{ name: 'ieee', title: 'IEEE' },
		{ name: 'apa', title: 'American Psychological Association 7th edition' },
	];

	it('offers pandoc’s own style first, then Zotero’s by title', () => {
		expect(Object.entries(styleChoices(installed, ''))).toEqual([
			['', 'Chicago author-date (pandoc’s own)'],
			['apa', 'American Psychological Association 7th edition'],
			['ieee', 'IEEE'],
			[ANOTHER_STYLE, 'Another .csl file…'],
		]);
	});

	it('keeps a style set before that Zotero doesn’t have, like a path, as a choice', () => {
		expect(styleChoices(installed, 'Styles/journal.csl')['Styles/journal.csl']).toBe('Styles/journal.csl');
		expect(Object.keys(styleChoices([], 'apa'))).toEqual(['', 'apa', ANOTHER_STYLE]);
		expect(Object.keys(styleChoices(installed, 'apa'))).toEqual(['', 'apa', 'ieee', ANOTHER_STYLE]);
	});
});
