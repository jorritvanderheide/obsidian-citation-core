// What a plugin takes from here, by name: the rules every plugin shares.
// What only one plugin decides is in that plugin. Nothing a plugin doesn't use; the tests import
// the modules themselves. The plugin bundles the source, so its esbuild needs
// a `text` loader for `.lua` and a `binary` one for `.ttf`, and its own
// declarations of both, as in `modules.d.ts` here.

// Reading a note, and what's in the vault.
export { goesIn, prepare, type Linked, type Options, type Prepared, type Vault } from './core/prepare';
export { commentSpans, splitComments, splitFrontmatter, stripComments, type CommentSpan, type NoteComment } from './core/strip';
export { segments, type Segment } from './core/code';
export { linkPosts, markdownLinks, wikilinks, type MarkdownLink } from './core/links';
export { unshown, type Unshown, type UnshownKind } from './core/unshown';
export { linkpathOf } from './core/citations';
export { lineBreaks, noteStyle } from './core/document';

// What cites, and the check before a run; how every run reads a note and formats its citations.
export { checkArgs, citingArgs, readingArgs, type Reading } from './core/document';
export { lostCitations, lostDialog, nearKey, propertyKey, type LinkKind, type Lost, type LostDialog, type LostReport, type LostSection, type Said } from './core/citations';

// Writing a citation, and the works to pick one from.
export { citationLink, citeQuery, linkAt, linkName, toggleAuthor, withPage, type CiteQuery, type LinkSpan } from './core/writing';
export { bibEntries, type Entry } from './core/bibliography';

// Running pandoc, and the files it needs.
export { ExportError, failureMessage, isFile, pandocFor, runCheck, withFiles, type CoreFiles, type Pandoc } from './pandoc';
export { findOnPath } from './core/installed';
export { insideVault, isBibFile, missingBibliography, missingStyle, notBibFile, settingPath, ANOTHER_STYLE, styleChoices, stylePath, withExtension } from './core/paths';
export { installedStyles, type Style } from './styles';
export { bibliographyKeys, hardLineBreaks, noteText, obsidianVault, resourcePath, type NoteApp, type VaultApp } from './vault';

// What a settings tab says about what it found.
export { bibliographyStatus, keyPropertyStatus, pandocStatus, styleStatus } from './core/status';
