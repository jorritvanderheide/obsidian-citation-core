// What a plugin takes from here, by name: the rules every plugin shares, and
// what In the Open and Take the Floor need for posts and slides until each
// moves them into its own core. Nothing a plugin doesn't use; the tests import
// the modules themselves. The plugin bundles the source, so its esbuild needs
// a `text` loader for `.lua` and a `binary` one for `.ttf`, and its own
// declarations of both, as in `modules.d.ts` here.

// Reading a note, and what's in the vault.
export { prepare, type Linked, type Options, type Prepared, type Vault } from './core/prepare';
export { splitFrontmatter, type Unshown, type UnshownKind } from './core/markdown';
export { lineBreaks, noteStyle } from './core/document';

// What cites, and the check before a run.
export { checkArgs } from './core/document';
export { keyPropertyStatus, lostCitations, nearKey, propertyKey, type Lost, type LostReport } from './core/citations';

// Writing a citation, and the works to pick one from.
export { citationLink, citeQuery, linkAt, linkName, toggleAuthor, withPage, type CiteQuery, type LinkSpan } from './core/writing';
export { bibEntries, byline, type Entry } from './core/bibliography';

// Running pandoc, and the files it needs.
export { ExportError, isFile, pandocFor, runCheck, withFiles, type Pandoc } from './pandoc';
export { findOnPath } from './core/installed';
export { expandHome, insideVault, isBibFile, missingBibliography, missingStyle, settingPath, stylePath, withExtension } from './core/paths';
export { installedStyles, type Style } from './styles';
export { obsidianVault, type VaultApp } from './vault';

// Due Credit's formats, still here while the core's tests read through them.
export { FORMATS, pandocArgs, pdfEngineIn, type Format, type Run } from './core/document';

// In the Open's posts and Take the Floor's slides, until each takes its own.
export { postArgs, postProperties, readReferences, type Post, type PostProperties, type PostRun, type Reference, type SlideRun, slideArgs } from './core/document';
export { slidesOf } from './core/slides';
