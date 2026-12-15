# Changelog

What changed in each version of the core, newest first. A plugin's own
changelog says what of this its users notice, in the release that moves to it.
Each version is a tag, and a plugin pins only a tagged commit.

## Unreleased

- **Breaking:** `lineBreaks` is no longer exported. No plugin imports it,
  since each reads the setting through `hardLineBreaks(app)`, which still
  uses it.

## 0.13.0

- `toggleAuthor` and `withPage` read a label as the filter does: `-@a` leaves
  the author out and toggles to `@a`, and after a no-break space no name is
  read, as in the filter. Before, Toggle author in citation did nothing to
  `-@a`, and could leave the author out of `see a` only in the note.
- What every run reads from Obsidian before pandoc, which each plugin wrote
  for itself, is in `src/vault.ts`: `noteText(app, file)`, the note from an
  editor it's open in, or from its file; `hardLineBreaks(app)`, from the
  vault's `app.json`; `resourcePath(adapter, file)`, the vault and then the
  note's folder; and `bibliographyKeys(paths, plugin)`, every key for the
  filter, with the sentence the three plugins say when a file can't be read.
  `noteText` takes an editor the note is open in anywhere, where the plugins
  took only the active one.
- `pandocStatus`, `bibliographyStatus` and `styleStatus` are what a settings
  tab says under Pandoc, Bibliography and Citation style about what it found:
  pandoc and its version, how many works the bibliography holds or what's
  wrong with it, and a style that isn't there, or that Zotero has none. The
  three plugins each wrote these sentences for themselves. Under
  Bibliography, a file that isn't a `.bib` points at "it", as In the Open and
  Take the Floor said; Due Credit named the whole setting.
- **Breaking:** `keyPropertyStatus` is in the same shape: the line to add to
  the setting's description, with its space, or empty when a note has the
  property or the setting is empty. Before, it was the sentence or null.
- `lostDialog(lost, keys, bibliography, { verb, shows })` is what the dialog
  before a run says about the citations it's about to lose: its title, a
  section for each kind of lost link with each key and the key it most
  likely was, and its button, or null when there's nothing to ask about. Due
  Credit, In the Open and Take the Floor each wrote it for themselves, and
  In the Open's had drifted: it had no singular, and said nothing under the
  links to no note. A plugin still draws it in its own dialog.
- `markdownLinks(text)` gives each Markdown link to a note with where it
  stands, its words and the note it links to, and `commentSpans(text)` each
  comment with where it stands, from one marker past the other. They are the
  rules `wikilinked` and `splitComments` read by, which are now built on them,
  for a plugin that has to keep every place in the note: Due Credit showed
  citations in the note with its own copies of both.
- **Breaking:** `byline` is no longer exported. Only Due Credit shows a
  work's authors and year, in Insert citation and in a citation shown as it
  reads, and it keeps that rule in its own `src/core/`.
- `citingArgs` takes `between`, a plugin's own filters to run after citeproc
  and before the filter that clears its paths, so In the Open's reference list
  can use it, and no plugin puts citeproc and its filters in order by hand.
- `failureMessage(error, plugin)` is what a notice says when a command fails:
  an `ExportError` as written, and anything else as a bug, with what it was.
  In the Open and Take the Floor showed an unexpected error as it came, as
  "Cannot read properties of undefined", where Due Credit said it was a bug.
- `notBibFile(name, plugin, inSettings)` says a bibliography isn't a `.bib`
  file, in the one sentence the three plugins each wrote for themselves, and
  points at "it" from under the setting.
- **Breaking:** `stylePath(value, vault, home)` takes the vault, and reads a
  path with a folder in it, `Styles/journal.csl`, from there, as
  `settingPath` reads one. Before, it passed such a path on as written, so
  pandoc looked for it in Obsidian's working folder and didn't find it. Due
  Credit's `noteStylePath` did this on its own, and can be this now. A web
  address stays as written, so a message about it names what was set.
- `linkName`, and so `withPage` and `toggleAuthor`, name a link typed with
  `.md`, `[[marsh2024.md]]`, without it, as `citationLink` already did. Before,
  Toggle author in citation wrote `-marsh2024.md`, which the filter doesn't
  read as leaving the author out, so the export still named them. A label it
  wrote that way, `-marsh2024.md`, reads as the name, so it toggles back.
- `runCheck` throws an `ExportError` when the filter's report isn't in the shape
  it should be, as it already did when there was no report. Before, it was a
  plain `Error`, so a plugin had to recognise it by its words. The message is
  the same.
- `imageLinks` reads a path on a Windows drive, `![](C:/x/b.png)`, as a file
  and asks the vault about it, as `obsidian.lua` and `unshown` already did.
  Before, it took `C:` for a scheme and left the image as written. What an
  export or a post gets is the same either way.

## 0.12.0

- `withFiles` takes `{ fonts: false }` to leave Open Sans out of its folder.
  The fonts are about 600 KB on every run, and only a PDF needs them. Due
  Credit runs pandoc often to show citations in the note, and makes no PDF
  there.
- `readCitation` and `CitationReading` are no longer exported. Due Credit now
  shows a citation by running the filter and citeproc through pandoc, so
  nothing else has to copy how the filter reads a label.

## 0.11.0

- `readCitation` reads a link that cites the way the filter does: the words
  before the key, what comes after it, and whether a `-` leaves the author
  out. For a plugin that shows a citation in the note without exporting it.
  `tests/pandoc.test.ts` holds it to the filter.

## 0.10.0

- `expandHome` is no longer exported: no plugin imports it, as the new
  `scripts/uses.mjs` shows, which lists the plugins that import each export.

## 0.9.0

- `missingStyle` says to choose another style, or pick the file again with
  Another .csl file…, since the missing style may be a file you picked.
- `styleChoices` ends with `ANOTHER_STYLE`, "Another .csl file…", for a
  plugin to open a file dialog when it's picked: for a style Zotero doesn't
  have, or a Zotero that keeps its styles somewhere else.

## 0.8.0

- `unshown` reads a Markdown image by `obsidian.lua`'s own rule, so a path
  on a Windows drive or with something after its extension, like
  `![](C:/x/a.pdf)` or `![](pic.png#x)`, is listed as left out, as it is.
- `withFiles` refuses a name for a plugin's own file that is a path, or
  one of the core's own files, as a bug: it could replace the citation filter
  or the metadata, or write outside its folder.
- The shared messages fit every plugin: the check's report says "the check
  for lost citations", where it said "the check before the export", and so
  does `keyPropertyStatus`. `missingStyle(path, settings)` says to pick
  another style from the list under the plugin's settings, where it said to
  type a name or a path.
- `segments`, what in a note is code, and `splitComments`, its comments
  apart from its text, are exported: Take the Floor's `slidesOf` reads a note
  by them.
- `unshown` lists a Markdown embed of a file that isn't an image,
  `![](Notes.md)`, as left out, which it is. A post lost it without a word.
- `styleChoices`, the choices a plugin's Citation style list shows: pandoc's
  own style, then Zotero's installed styles by title, and a style set before
  that isn't among them. It was Due Credit's; In the Open and Take the Floor
  show the same list.
- **The core knows no plugin.** What only one plugin uses left it, and
  `prepare` and `withFiles` take what differs:
  - `prepare`'s options are `keyProperty`, `metadata(frontmatter, title)`,
    the plugin's own, and `title`, false to keep the H1 in the body. Its
    links are read as before. `name`, `noteStyle`, `post`, `postOf` and
    `slides` are gone, and so are `Prepared`'s `unpublished` and
    `unshown`.
  - `withFiles(prepared, own, use)` writes the shared filters, Open Sans and
    the metadata, and the plugin's `own` files by name, and hands `use` all
    their paths and the `folder` (`CoreFiles`). The Markdown template,
    `post-references.lua`, `slides.lua`, `references` and `slideshow` are
    gone from it.
  - Gone to the plugins: `documentMetadata` and `DOCUMENT_KEYS` and
    `MARKDOWN_TEMPLATE` (Due Credit), `postArgs`, `postMetadata`,
    `postProperties`, `POST_KEYS`, `readReferences` and
    `post-references.lua` (In the Open), and `slidesOf`, `slideArgs` and
    `slides.lua` (Take the Floor). Each takes its code and tests from the
    `0.7.0` tag.
  - `unshown` and `linkPosts` stay, since they read a note by the core's
    rules and say what its steps do. A plugin calls them itself now: they're
    exported, with `wikilinks`, `linkpathOf`, `stripComments` and `goesIn`,
    which says whether `prepare` puts an embed in, for `unshown`.
## 0.7.0

- `core/markdown.ts` is split by concern: `code.ts` (`segments`, what is
  code or math), `strip.ts` (properties, comments, plugins' blocks, tags,
  block IDs), `structure.ts` (footnotes, the title), `embeds.ts` (embedded
  notes and images), `links.ts` and `unshown.ts`. What `src/index.ts`
  exports is the same.
- A lone `@` or `-@` is a citation search, with an empty `query`
  (`citeQuery`), so a plugin's list can open as the `@` is typed. It
  waited for a character after it.
- A link or image in an embedded note leads where it leads from that note.
  With Obsidian's links written as relative paths, a paper linked in an
  embedded chapter, `[[../../Literature/Marsh (2024)]]`, resolved from the
  exported note, went out as its words with your folders in them, and the
  check didn't list it. `Vault.resolve` takes the embedded note's path as
  a second argument, which `obsidianVault` passes on to Obsidian.
- A PDF engine pandoc 3.7 can't find is explained too: it names the engine
  without quotes, which `explainPandocError` didn't read.
- A pandoc path pasted with quotes around it, as Windows' Copy as path
  writes it, works (`pandocExecutable`).
- A citation without the author of a key with a slash, written by the key,
  `[[jones/2019|-2019]]`, leaves the author out. The filter didn't find the
  key in the label, which names it by its last part, as `citationLink`
  writes it.
- A paper linked in a property that goes into the document, like
  `abstract: Builds on [[Marsh (2024)]]`, cites: `prepare` reads the links
  in the metadata too, as pandoc does. Before, it came out as words, and the
  check said the bibliography lacked a key it had.
- The filter takes the keys of the bibliographies from the plugin, as the
  third argument of `withCitationKeys` (`bibliography-keys`), or as
  `bibliographyKeys` given to `withFiles`, and then opens no file. Lua
  opens a file by its bytes, so on Windows a bibliography under a user folder
  like Jörg's could go unread, and every citation went out as words. A `~` in `-M bibliography=~/lab.bib` did the same, since
  Lua doesn't read `~`. Without the keys, as in a run by hand, the filter
  reads the files as before.
- An image by reference of a file that isn't an image, `![x][r]` with
  `[r]: Notes.md`, is left out (`obsidian.lua`). Pandoc packed the whole
  note into a Word export, properties and comments too, as it did for
  `![](Notes.md)` before `imageLinks` took that out. The filter now drops
  any image of a file without an image's extension, whatever form it came
  in.
- A note that starts with a byte order mark, an invisible character some
  Windows editors write first, keeps its properties out of an export
  (`splitFrontmatter`). Embedded, its properties went out as text.
- A block embed of a paragraph right under a code block, `![[note#^id]]`,
  takes the paragraph only. It took the code block's second half too, and
  the rest of the note then read as code: its tags, images and paper links
  went out as written, a PDF it embedded went into a Word file, and the
  check listed a paper as missing from the bibliography.
- `obsidianVault(app, source, parseYaml)` answers `prepare`'s questions about the
  vault from Obsidian, which each plugin wrote out alike. It names only the
  parts of Obsidian it uses, by their shape.
- For a post, `unshown` no longer lists an embedded note as left out when the
  vault can read it and `prepare` puts it in (`unshown`'s `goesIn`).
- `expandHome` reads `~\` as the home folder too, as Windows writes it:
  `~\Zotero\library.bib` was taken for a folder in the vault.
- A Markdown embed of a file in the vault that isn't an image, `![](Notes.md)`
  or `![](paper.pdf)`, which Obsidian writes with wikilinks off, is left out
  (`imageLinks`). Pandoc packed the whole file into a Word export, comments
  and properties too. This was so in 1.x as well.
- An embedded Excalidraw drawing is left out, as 1.x left out every embed:
  its file is Markdown, so it went in with the drawing's data and a note to
  switch views. A note named `….excalidraw.md`, or with an `excalidraw-plugin`
  property, counts as one.
- On Windows, `findOnPath` takes only a `.exe` or `.com`, which Node starts
  without a shell, and `exists` must say whether a file is there: `isFile`, now
  exported, says so. A `pandoc.cmd` earlier on the PATH, or a folder called
  pandoc, was found and then didn't start. A pandoc that won't start says it
  should be the program, not its folder, only when it is a folder.
- A `#` straight after a link stays, `[[Marsh]]#draft`: since tags are read
  outside links, the piece after a link counted as the start of a line.
- A key with spaces around it in a link, `[[ marsh2024 ]]`, cites: the filter
  trims it as it trims a linkpath. Before, it was neither cited nor listed.
- No citation goes missing from the check when `prepare`'s scan and pandoc
  read a note differently. `lostCitations` asks the vault about every link
  the filter reports (`linkOf`, from `prepare`, where `linked` held only the
  links the scan found). The case found: a block embed above which a code
  block had a blank line in it. `partOf` now takes the whole code block.
- The key map and the check's report go through pandoc, not through files the
  filter opens: the map in the metadata file, as hexadecimal
  (`withCitationKeys`), and the report in the metadata of pandoc's JSON
  output (`citation-report`, `reportIn`). Lua opens files by bytes, which can
  miss a temporary folder under a user name like Jörg on Windows. A run takes
  no `citationKeys` path any more, `withFiles` writes no `citationKeys` or
  `lost` file, and `runCheck` reads `checked`.
- `citationLink` names the note without its folder in the label,
  `[[Literature/a|-a]]`: the filter finds the name there only as a word of its
  own, so `-Literature/a` cited with the author after all.
- An old pandoc, 3.1.1 to 3.6.3, comes with its warning (`notice`) from every
  `pandocFor`, where it came once a session: a settings tab asking first used
  it up, and the export said nothing.
- Pandoc older than 3.1.1 is refused (`OLDEST_PANDOC.reads`). The filter now
  uses `pandoc.json`, which 3.0 and 3.1 lack, so every run stopped with a Lua
  error while the version check let them through.
- On macOS, pandoc runs with the folders its installers use added to its PATH
  (`searchPath`, `programFolders`), so it finds xelatex or typst there too,
  and xelatex the programs it runs. Finding them wasn't enough: pandoc looked
  them up on Obsidian's own PATH. `keyPropertyStatus` says a changed key isn't
  caught without the property.
- A `Pandoc` from `pandocFor` says which program runs (`executable`) and
  its version (`version`, from `pandocVersion`), for a settings tab to show.
  `runCheck` needs only its `run`.
- `src/index.ts` names what a plugin uses, where it exported every module
  whole. Gone from it, and still in their modules for the tests: the
  pipeline's single steps (`segments`, `splitComments`, `unshown` and the
  rest), `NoteComment`, `installedPandoc`, `installedVersion`, `pandocAge`,
  `pandocVersion`, `DEFAULT_PANDOC`, `OLDEST_PANDOC`, `tooOldPandoc`,
  `oldPandoc`, `searchPath`, `programFolders`, `explainPandocError`,
  `pandocFailure`, `styleTitle`, `readLostReport`, `reportIn`, `linkpathOf`,
  `cslPath`, `within`, `LOCATOR_TERMS`, `isLocator`, `typedLocator`,
  `MARKDOWN_TEMPLATE`, `documentMetadata`, `postMetadata`, `POST_KEYS`,
  `withCitationKeys` and `Deck`. Gone with the built-in pandoc, from
  `wasm.ts`: `builtInFolder`, `loadBuiltIn`, `downloadBuiltIn` and `runWasi`.
  Gone with the old check: `Missing` and `Choice`.
- **What only Due Credit decides moved to Due Credit:** `splitArgs`, `refused`
  and `inputFiles` (the guard on its Pandoc arguments), `choosePdfEngine`,
  `noteOverrides`, `noteStylePath` and `missingNoteFile`. The core keeps the
  rules every plugin shares.
- **Due Credit's formats moved to Due Credit too:** `pandocArgs`, `FORMATS`,
  `Format`, `Run`, `pdfEngineIn` and the look of a PDF. A plugin builds its
  own arguments from `readingArgs`, how every run reads a note, and
  `citingArgs`, citeproc and what runs after it, with its own format in
  between. `checkArgs` passes your arguments on as they are, without taking
  out `--natbib` and `--biblatex`: that was for Due Credit's old LaTeX
  export, and Due Credit does it now.
- `bibliographiesIn` and `inFolder` are gone: nothing used them once the
  check became pandoc's and the papers folder went.
- A check report that isn't the filter's, or none at all, is called a bug
  with a request for an issue (`readLostReport`, `runCheck`). Before, one
  that didn't parse read as "nothing lost", and the export went ahead.
- A pandoc that can't start, like a folder set where the program should be,
  says so: "Couldn't run pandoc at …: it should be the pandoc program, not
  the folder it's in." Before, it was blamed on your Pandoc arguments, or
  shown as Node's own error.
- On macOS, pandoc, xelatex and typst are found where the installers put them,
  `/usr/local/bin`, `/opt/homebrew/bin` and `/Library/TeX/texbin`, which an app
  started from the Dock doesn't have on its PATH (`findOnPath` takes the
  platform). Without one, the message says pandoc couldn't be found, and how
  to set its path, where it said pandoc isn't installed.
- A word with `#` inside a link stays as written: `[[marsh2024 #p. 12]]`
  lost its `#` to the tags being taken out, and cited nothing.
- An embedded note can go in with the note. When a plugin gives the vault a
  `read`, `prepare` puts `![[note]]`, `![[note#Heading]]` and
  `![[note#^block]]` in as the text Obsidian shows there (`embedNotes`),
  without the embedded note's properties and comments, a whole note without
  its leading H1, which is its title, and with footnote
  labels of its own. Without `read`, nothing changes: an embedded note is
  left out, as before.
- `citeQuery` says what someone is searching for when they type `@` to cite
  in a note, or that the `@` isn't one: inside a word, after `[` or `(`, in a
  wikilink or in code. After `-@` the author is left out, and a `#` starts
  a page: `@marsh#12`.
- `citationLink` can leave the author out: `[[key|-key]]`.
- A pandoc-crossref label, like `@fig:sales`, stays a citation in the filter,
  so a `--filter pandoc-crossref` after it can number it. Before, it went
  back to its words, as a handle does.
- **The built-in pandoc is gone,** until people ask for it: `wasm.ts`,
  `builtInPandoc`, `Mounts`, `seen`, `seenArgs`, `zipEntry`, `BUILT_IN`,
  `cacheFolder` and `choosePandoc`. The plugins run the pandoc you installed.
  `pandocFor(setting, vault, settings)` takes no download any more, and
  `Pandoc` has no `builtIn`, `see` or `delimiter`: paths go to pandoc as they
  are, and the resource path is joined with Node's `path.delimiter`. A
  missing pandoc says how to install it. What stays of `core/built-in.ts` is
  in `core/installed.ts`, with `TESTED_PANDOC` and `pandocExecutable`.
- **The LaTeX export is gone.** `Format` is Word, PDF or Markdown, and
  `styled` with it, since every format now renders citations with citeproc.
  `--natbib` and `--biblatex` in your arguments, left from it, are still
  taken out, so they don't stop a PDF.
  `obsidian.lua`'s rule that took highlights out of a `.tex` file goes with
  it: no plugin writes one, and a PDF kept its highlights all along.
- **Pandoc does the check, and the filter is the only reader of citations.**
  A plugin runs pandoc first with `checkArgs` (`runCheck`), the filter
  reports the links it turned into words and the keys it read, and
  `lostCitations` sorts them. Each linked note's key goes to the filter as
  `citation-keys`, from `prepare`'s `citationKeys`, so the filter points
  those links at their keys itself, and `withFiles` takes `{ metadata,
  citationKeys }`. Gone: `citeByKey`, `renameInAlias`, `keyOf`,
  `missingKeys`, `bibKeys`, `papersFolderStatus`, `prepare`'s `keys`,
  `papersFolder` and `missing`, and the tests that held the TypeScript copy
  to the filter. `prepare` gives `linked` and `unpublished` instead. A paper
  note without a key property is a note of your own now: the papers folder
  that made it a paper is gone. `checkArgs` passes your Pandoc arguments too, so a
  `--bibliography` there counts, and `isBibFile` says whether a file is one
  the filter reads keys from.
  The filter trims a linkpath the way JavaScript's `trim` does, as `prepare`
  names it, so a link with a no-break space around its name finds its key,
  and a generated test holds `prepare` and the filter to each other on
  hundreds of links in every form Obsidian writes.
- `installedStyles` lists the styles in Zotero's styles folder by title,
  with the name the citation style setting takes, and `styleTitle` reads a
  style's title.
- A failed run says what it means first when it's one of the usual PDF
  failures: a LaTeX package that isn't installed, a font that isn't, or a
  PDF engine pandoc can't find (`explainPandocError`, `pandocFailure`).
  Pandoc's own words follow, the first lines only.
- `noteOverrides` reads the citation style and Word template a note asks
  for in its `csl` and `reference-doc` properties, `noteStylePath` finds
  that style, and `missingNoteFile` says when either isn't there. Neither
  property goes along as metadata.
- `prepare` no longer lists a link to no note whose name has a space in
  `missing.unresolved`: no key has one, so it's a note not written yet.
  `nearKey` finds the key a missing one most likely was.
- A PDF can go through typst. A run's `pdfEngine` picks xelatex or typst
  when your arguments name no engine (`pdfEngineIn`), `choosePdfEngine`
  says which is installed, and typst gets Open
  Sans and A4 of its own. The LaTeX lines, Open Sans for fontspec and the
  `header-includes`, go only to a LaTeX engine: before, they went along with
  `--pdf-engine=typst` too, which put them in its document as they were.
  With an engine of yours, Due Credit's own `--pdf-engine` is left out.

## 0.6.0

- A note can be read as slides. `slidesOf` splits it at each `---` and keeps each
  slide's `%%comments%%` apart as what you say over it, `prepare` takes a
  `slides` option that leaves its headings alone, and `slideArgs` with
  `pandoc/slides.lua` makes the slides, each with the full reference of what it
  cites at its foot and the reference list on a slide of its own. Nothing an
  export or a post does changes.

## 0.5.1

- A `%%comment%%` after a line that only looks like a code fence stays out
  of the export and the post. A ```` ``` ```` indented four spaces at the top
  of a note opened a code block that ran to the end of the note, so every
  comment after it was kept as code. Code blocks and code spans are now found
  as CommonMark finds them, in quotes and list items too, and a test holds
  the core to CommonMark's own parser. That closes a few more ways a comment
  was kept: after a closing fence indented four spaces, after a quoted line
  that looked like the closing fence of a block outside the quote, and next
  to a code span that began in a heading, an indented code block or an
  earlier line of a quote.
- A note with a very long line of list markers or a very deep list no longer
  holds up an export or a post for seconds or minutes. Each level of nesting
  read the rest of the line again.
- Add page to citation and Toggle author in citation no longer take a number
  after a no-break space in a label for a page. The export never did, so the
  two now agree.

## 0.5.0

- An installed pandoc is asked its version before it runs. One older than 3.0,
  which can't read a note, is refused with a message that says which version
  is needed. From 3.0 to 3.6.3, pandoc turns some citations into plain
  text without a word: a key with a colon, a link to a heading, and in 3.6.3
  and earlier sometimes every citation in an export. It still runs, and
  `pandocFor` gives a notice for the plugin to show, once a session. Debian 13
  and Ubuntu 24.04 install a pandoc in that range.
- A backslash before a space goes to pandoc as written again, which reads it
  as a space that doesn't break. 0.3.2 doubled it so it showed, but that also
  doubled backslashes in a wikilink's target and alias, in indented code and
  in raw HTML. To show a backslash before a space, write `\\`, as Obsidian
  shows it too.
- A Markdown link to a note without `.md`, `[Smith](smith-2017)`, is read as a
  link to that note, as Obsidian reads it, and so is one with a title or with
  brackets in its words, `[see [1]](smith-2017.md "Smith")`. One after an
  escaped backslash, `\\[x](y.md)`, is read too. The pipe of the wikilink it
  becomes is always `\|`, so a link in a table row without a leading `|` no
  longer splits its cell.
- Math is found as pandoc finds it. A dollar sign escaped with a backslash,
  `\$5`, starts no math, math doesn't run past a blank line, and `$…$` can
  hold one line break. A link next to a price is read, and the list of what a
  post won't show no longer takes prices for math.
- `bibliographiesIn` takes a second argument, whether the plugin gives pandoc
  a `--bibliography` of its own. Pandoc ignores `-M bibliography=…` when
  there's one, so then the check no longer reads keys from it. A bundled
  `-sM bibliography=…` is read too.
- The check reads a `.bib`'s keys exactly as the filter does: a byte order
  mark only at the start of the file, an entry type of letters and digits,
  and a key with a no-break space in it whole. It listed a few citations as
  lost that weren't, and missed a few that were.

## 0.4.0

- `prepare` lists what a post won't show as Obsidian does, as `unshown`, so a
  plugin can say so before it sends: callouts, math, Mermaid diagrams,
  embedded notes, plugin blocks and links within the note, and in Markdown,
  highlights and image widths.
- A post shows math as written, in code, and math in a paragraph of its own
  as a code block. In Markdown it had dollar signs around code, which no site
  but GitHub draws, and in HTML it was spelled out in letters and signs as far
  as they went. Exports keep their math.

## 0.3.2

- A Markdown link is read as a wikilink only when it points at a note, a `.md`
  file. 0.3.0 also took links to web pages, folders and PDFs for links to
  notes, and listed them in the check. A link in a table no longer splits its
  cell, a path with parentheses is read whole, and an image inside a link, a
  footnote, an escaped bracket and math are left alone.
- A backslash before a space exports as written, so a quote ending in a
  Windows path like `C:\temp\` keeps its last backslash. Pandoc read one there
  as a space that doesn't break.
- The check before an export reads four more cases as the filter does: a `]`
  in a link's words, a note in the papers folder named for a key with a slash,
  a bibliography with old Mac line endings, and, for the plugins,
  `bibliographiesIn` finds a bibliography given as `-M bibliography=…`.
- The temporary folders an export or a post uses are called
  `obsidian-citation-core-…` for both plugins. They were named for Due Credit,
  and the built-in pandoc's for nothing in particular.

## 0.3.1

- Pandoc arguments let `+RTS` through again, as before 0.3.0. Refusing it
  would stop exports that use it, like `+RTS -N4` to run faster, and its
  options that write a file do no more than a `--lua-filter` of yours could.
  No plugin released 0.3.0.

## 0.3.0

- A backslash before a word exports as written, `C:\path\x` and `Back\slash`,
  as Obsidian shows it. Pandoc read them as LaTeX commands and left them out of
  every export, words and all. LaTeX you wrote on purpose, like `\newpage`, now
  prints as text too: write it as a raw block, `` `\newpage`{=latex} ``, and
  it still reaches a PDF or LaTeX export.
- An entry with its key on the line after the brace is read, so citing it
  works. 0.2.0 turned an in-text citation of such an entry into plain text.
- Two bibliographies, the setting's and one under Pandoc arguments, are both
  read. Every wikilink citation came out as plain text with two.
- A citation key with a slash in it, like `[[jones/2019]]`, is a citation. A
  link read it as a folder and a name, so it came out as plain text, and the
  check before an export didn't say so.
- A Markdown export leaves an image and the line in italics under it as
  Obsidian shows them, the caption on its own line. 0.2.0 put a blank line
  between them, which made the caption a paragraph of its own.
- A Markdown link to a note, `[Smith](smith-2017.md)`, which Obsidian writes
  with "Use [[Wikilinks]]" off, is read as the wikilink it means. A link to a
  paper note under another name cites its key, a post links to a published
  note, and the check before an export lists one that won't cite.
- Pandoc arguments also turn down `+RTS`, which gives options to the runtime
  pandoc runs on, and one of those writes a file of its own.
- For the plugins: `bibliographiesIn` finds every `--bibliography` in Pandoc
  arguments, so a check can read their keys as well as the setting's.

## 0.2.0

- A Markdown export keeps an image's caption as the italic line under it, as
  written. A pandoc older than the one the tests expect left the caption out
  altogether.
- A citation key with a colon in it, `[[smith:2017]]`, is a citation. It used
  to be taken for a web address and exported as its words, and the check
  before an export didn't say so.
- A bare `@word` whose key isn't in the bibliography, a handle in your prose or
  in a passage you quoted, stays as written instead of becoming "(jack?)". In
  brackets, `[@typo]`, it's still a citation.
- An embed with alt text and a width, `![[figure.png|A chart|300]]`, keeps
  its width.
- Pandoc arguments refuse an option however it's written: run together after
  another, as in `-sd x.yaml`, or shortened, as in `--extr=dir`. Either could
  write a file into the vault.
- For the plugins: `stylePath`, `missingBibliography` and `missingStyle`, so
  the style folder and the messages for a missing file are written once, and
  the style message says a style can be a path. `keyPropertyStatus` and
  `papersFolderStatus`, for a settings tab to say when the citation key
  property or the papers folder matches no note.
- A post reads the note exactly as an export does, from one list of pandoc's
  arguments.
- The tests say first when they run against another pandoc than 3.13, and the
  checks run on every push to the GitHub mirror.

## 0.1.0

What Due Credit 1.6.0 and In the Open 1.3.0 bundle, the first commit with a
version.
