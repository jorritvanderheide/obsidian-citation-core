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
   a `read`, as `obsidianVault` does. A plugin that gives none, as In the Open
   and Take the Floor don't yet, leaves embedded notes out in step 12. `![[note]]` is the note without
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
    sections further down.
11. **Resolve images** (`imageLinks`, then `imageEmbeds`). A markdown image
    of a file in the vault, `![A chart](figure.png)`, and an embed,
    `![[figure.png|300]]`, both become a markdown image of the file Obsidian
    would show, the second 300 pixels wide; `![[figure.png|A chart|300]]` is
    both. Images on the web stay as they are.
    Other embeds, such as PDFs, canvases, and notes that weren't put in, are
    dropped.

Then `documentMetadata` builds the metadata: the title (the lifted H1, the
`title` property, or the file name), the reference list's heading, and only the
properties in `DOCUMENT_KEYS`.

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
`bibEntries`. None of it is a file the filter opens: Lua opens files by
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
likely was. The filter is the only place that decides what cites, so a
`--bibliography` in someone's Pandoc arguments counts without any code here.

## A post

In the Open makes a note into a post for a website instead of a file. It runs
the same steps, with `post` in `prepare`'s options, which makes the metadata a
post's (`postMetadata`). The frontmatter keys that go along are `POST_KEYS`
(`postProperties`), in place of `DOCUMENT_KEYS`.

`postOf` says which notes are posts themselves. A link to one of them goes to
its post (`linkPosts`). A link to a note of your own that has no post is
listed in `unpublished`.

`unshown` lists what the post won't show as Obsidian does, read from the note
without its comments, so that a plugin can say so before it sends: callouts,
which are quotes under their title in bold, math and Mermaid diagrams, shown
as written in code, embedded notes and plugin blocks, which are left out, and
links to a heading or block in the note itself, which are their words. In
Markdown, highlights and image widths too, which HTML keeps.

`postArgs` reads the note the same way. It moves every heading a level down,
because the site shows the title as the page's one level 1 heading, and makes
one of two things:

- **Markdown**, GitHub's without raw HTML, for a site that takes the
  references extension. With `link-citations`, each citation links to its
  entry, `#ref-<key>`, and `pandoc/post-references.lua` takes the entries out
  of the text into a file of their own, as JSON (`readReferences`). It runs
  after `--citeproc` and before `after-citeproc.lua`, which clears the
  bibliography it reads the works' DOIs from.
- **HTML**, finished, for any other site: citations as words, and the
  reference list at the end, under its heading.

In both, `pandoc/obsidian.lua` writes math as written, in code, and math in a
paragraph of its own as a code block: a site draws no math, and GitHub's
Markdown would write it in a form only GitHub draws. A document keeps it.

## A note as slides

`slidesOf` in `src/core/slides.ts` runs before `prepare`. It's the one place a
note is split into slides, because the notes have to land on the right slide
and comments never reach pandoc:

1. **Take out the comments** (`splitComments`), the same way `stripComments`
   does, keeping the words of each `%%comment%%`. These are what you say over
   the slide, and they leave here on their own, so they can't end up on a slide
   or in a file. An HTML comment stays yours alone.
2. **Find the breaks.** A break is `---` alone at the start of a line, with a
   blank line or a heading above it, or nothing at all. Directly under a line
   of text it makes that line a heading, indented it can belong to a list, and
   in code it is code, and in a `:::` block it stays a rule. `***` and `___` stay
   rules. In an HTML block a break is still read, so pandoc makes fewer slides than
   `slidesOf` finds, and a plugin has to say so.
3. **Mark each break** with a `.slide-break` div, and drop any slide with no
   words and no notes.

`prepare` then reads the marked note with `slides: true`, which leaves the first
heading on its slide and every heading at its level. `slideArgs` reads it as
for a document, and writes `html5`, because `obsidian.lua` writes math as code
for `html`, which is a post.

`pandoc/slides.lua` runs last, after `after-citeproc.lua`. It makes one `.slide`
of each piece and writes math as MathML. Each slide gets a `.slide-foot` with
the full reference of each work it cites, in a `.slide-reference`, and its
footnotes, in a `.slide-note`, numbered from 1 on each slide. A citation that
became a footnote, under a style that cites in them, gets no reference as well,
since the footnote has the page and the reference doesn't. The reference list
goes on a `.slide.references` of its own, at the end. Which element a slide is
differs, since pandoc writes a `section` for one that starts with a heading, so
a plugin finds them by class.
