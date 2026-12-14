# Pipeline

`prepare` in `src/core/prepare.ts` turns a note into what pandoc is given. A
new step goes there, in its place in the order.

## The steps, in order

1. **Split off the frontmatter** (`splitFrontmatter`). It becomes the
   document's metadata, never pandoc's input.
2. **Strip comments** (`stripComments`). `%%…%%` and `<!-- … -->`, across lines
   and past code, each closed only by its own marker. A comment left open runs
   to the end of the note, to be safe.
3. **Put embedded notes in** (`embedNotes`), when the plugin gives the vault
   a `read`, as `obsidianVault` does and Due Credit's export uses. In the Open
   and Take the Floor give none on purpose, so embedded notes are left out, in
   step 11. `![[note]]` is the note without
   its leading H1, which is its title, as the note's own H1 is the document's,
   `![[note#Heading]]` the heading and its section, and `![[note#^abc]]`
   the paragraph, list item or table that block ID names. The embedded text
   loses its properties and comments first, so a comment left open in it ends
   where it does. A link or image in it that leads somewhere else from the
   note it goes into, like a relative path, `[[../../Literature/Marsh]]`, is
   written as the path it leads to from the embedded note. Embeds in it go in
   too, except one of a note it's already inside. Its footnotes get labels of their own, so its `[^1]` stays apart
   from the note's. Under a quote or list item, the text goes in under the
   same quote or item. An embed in a sentence splits the paragraph around it,
   and one in a table row is left out, since a cell can't hold a paragraph.
   Every step after this one reads the embedded text as part of the note, so
   its links are checked and cited, its headings move up with the rest, and
   its images are found. A link in it is found from the note being exported,
   which is the same note unless two notes share a name.
4. **Make Markdown links wikilinks** (`wikilinked`). Obsidian writes a link to a
   note either way, and reads `[Smith](smith-2017.md)` as `[[smith-2017|Smith]]`,
   so every step after this one has one kind of link. A path without an
   extension is a note too, as Obsidian reads it, and a title is dropped. The
   pipe is written `\|`, which holds in a table row and reads as `|`
   everywhere else. Web addresses, anchors, folders, other files and images
   stay as they are.
5. **Strip block IDs** (`stripBlockIds`). `^abc123` at the end of a line, or on
   a line of its own.
6. **Drop plugin blocks** (`dropPluginBlocks`). Fenced `dataview`,
   `dataviewjs`, `tasks`, `query` and `base` blocks, because an export would
   show only their query.
7. **Strip tags** (`stripTags`). A line of tags goes, line and all. A tag in a
   sentence stays as its word: `#project/alpha` is "project/alpha".
8. **Read the links** for what each one is in the vault (`linkOf`): a paper
   note, with a key property, or another note or file. Each paper note's key
   goes to the filter (`citationKeys`), which cites it. The check before a run
   is pandoc's own: see [The check](#the-check).
9. **Rewrite footnotes** (`footnotes`) the way pandoc reads them, which isn't
   always how Obsidian does: a definition gets a blank line before it, a
   reference gets the spelling of its definition, and a label defined twice
   keeps its first definition.
10. **Lift headings** (`liftHeadings`). A leading H1 becomes the title and
    every other heading moves up a level, unless the note uses H1 for its own
    sections further down. With `title: false`, as for slides, nothing moves.
11. **Resolve images** (`imageLinks`, then `imageEmbeds`). A markdown image
    of a file in the vault, `![A chart](figure.png)`, and an embed,
    `![[figure.png|300]]`, both become a markdown image of the file Obsidian
    would show, the second 300 pixels wide; `![[figure.png|A chart|300]]` is
    both. Images on the web stay as they are.
    Other embeds, such as PDFs, canvases, and notes that weren't put in, are
    dropped.

Then the plugin's `metadata` (`Options.metadata`) builds the metadata from
the parsed properties and the title, the lifted H1 or null. Pandoc reads the
metadata as Markdown too, so its links are read for what they are, like the
note's.

## Why the order matters

- **What never leaves goes first.** Comments are stripped before anything reads
  the note, so nothing in a comment can become a citation, a heading or an
  image.
- **Headings are promoted here, not with `--shift-heading-level-by`,** which
  would also demote the References heading citeproc adds afterwards. Markdown
  output is the exception. There the title is a heading at the top, and
  pandoc's shift is what moves everything else under it, References included.

## Code is only characters

Every rewrite of the note goes through `segments` in `core/code.ts`, and
leaves fenced code blocks and backtick spans alone. A comment marker, tag or link inside code
is text, and stays exactly as written.

`segments` finds the fenced blocks as CommonMark does, with the quotes and
list items around them and their lazy lines. A fence indented four spaces past
its quote or list item is no fence, a closing fence is indented three spaces at
most, and a block ends with the quote or list item it's in, closed or not. A
span is read across the lines of one paragraph, and never into the next block.
An indented code block counts as text. Its code spans are read, and so are an
HTML block's, since pandoc reads Markdown in HTML. Read as text with no spans,
a single `%%` in backticks there would hide the rest of the note.
`tests/commonmark.test.ts` holds all of this to commonmark.js, CommonMark's
reference parser, on thousands of generated notes.

`segments` is there to keep comments from leaking. Where it disagrees with
CommonMark about what is code, only one kind of mistake matters. That's text it
treats as code when CommonMark doesn't, because a comment in it would be kept.
The conformance check in the [README](../README.md#the-conformance-check) looks
for exactly that.

## What pandoc is told

`readingArgs` in `core/document.ts`, which every run starts with, reads the
note as pandoc's markdown with Obsidian's habits switched on (wikilinks with a
title after the pipe, highlights, lists without a blank line before them, hard
line breaks unless strict line breaks are on) and pandoc's own table syntaxes
and blank-line rules switched off, because Obsidian doesn't have them.

Raw TeX is off as well. Obsidian shows a backslash before a word as it is,
`\slash` and `C:\path`, and pandoc read those as LaTeX commands and left them
out. A command meant for LaTeX goes in as a raw inline, `` `\newpage`{=latex} ``.

Pandoc's implicit figures are off too. Pandoc would make an image alone in its
paragraph a figure, with its alt text as the caption, which Obsidian never
shows. A figure is an image with an italic line right under it instead:
`pandoc/obsidian.lua` makes the line its caption, and the image keeps its alt
text. A Markdown export leaves the paragraph as Obsidian shows it, since
pandoc's Markdown has figures only in a recent pandoc and an older one left the
caption out. A post in GitHub's Markdown, which has no figures, gets the image
and its caption in italics as two paragraphs.

The tests expect the pandoc the core's flake pins (`TESTED_PANDOC` in
`src/core/installed.ts`), because citeproc formats some entries
differently from one version to the next. Run them in `nix develop`; against
another pandoc, the first test to fail says so.

Pandoc's own markdown has to be the reader, because its CommonMark reader has
no `[@key]` citations.

## The check

Before a run, a plugin asks pandoc which citations are about to be lost. It runs
pandoc on the prepared note with the reading arguments, your own arguments and
the filter, without citeproc (`checkArgs`, `runCheck`). The filter puts a
report in the metadata of pandoc's JSON output (`citation-report`,
`reportIn`): every wikilink it turned into words, by its linkpath and the key
it read it as, and every key in the bibliographies. The vault's side, each
linked note's citation key, goes in the metadata file (`withCitationKeys`),
and so does every key in the bibliographies, which the plugin reads with
`bibliographyKeys`. None of it is a file the filter opens: Lua opens files by
bytes, which can miss a file under a user folder like Jörg's on Windows. The
filter reads a bibliography itself only when it isn't given the keys, as in a
run by hand.
`lostCitations` sorts the links by `linkOf`, asked of every link the filter
reports, so one the scan before pandoc read otherwise is still listed:

- **A paper note** whose key the bibliography lacks is listed by that key,
  usually one Better BibTeX changed.
- **A link to no note** is listed by the key it was read as, unless that has a
  space, which no key has: `[[Situated knowledge]]` is a note not written yet.
- **A note of your own** is never listed. It's words by design.

`nearKey` then finds, among the report's keys, the one a missing key most
likely was, and `lostDialog` says it all as the dialog before a run shows
it, with the plugin's own verb. The filter is the only place that decides what
cites, so a `--bibliography` in someone's Pandoc arguments counts without any
code here.

## What's each plugin's own

The steps above are every plugin's. What a plugin makes of the result is its
own, and its own `docs/` say how: Due Credit's formats and metadata, In the
Open's posts and Take the Floor's slides. A plugin passes in what differs:

- **The metadata** (`Options.metadata`), from the note's parsed properties and
  its title. A plugin passes on only the properties its output needs, since
  pandoc's Word writer keeps every other one in the file.
- **Whether the H1 is the title** (`Options.title`). Slides keep every heading
  where it is.
- **Its own files** (`withFiles`' `own`): a template, or a filter of its own,
  written next to the shared ones for each run.
- **Its own filters after citeproc** (`citingArgs`' `between`), which read
  what citeproc wrote before `after-citeproc.lua` clears its paths, as In the
  Open's reference list does.

Two pieces only In the Open calls stay here, because they read a note by these
same rules: `unshown`, what a post shows otherwise than Obsidian does, and
`linkPosts`, which makes a link to a note with a post a link to that post.

Up to 0.7.0, the core held In the Open's posts and Take the Floor's slides too.
Each plugin takes that code from the `0.7.0` tag when it moves to a newer core.
