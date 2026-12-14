# Citation core

**How a note becomes pandoc's input, with its links turned into real citations.**

This is the part of [Due Credit](https://codeberg.org/BW20/obsidian-due-credit)
that [In the Open](https://codeberg.org/BW20/obsidian-in-the-open) uses too. It
turns a note into pandoc's input, works out which links are citations and how
to write one, reads the works in a `.bib` file, and builds the arguments pandoc
runs with. It has no interface and no settings of its own. Each plugin bundles
it into its own `main.js` and connects it to Obsidian.

## What's here

| Path | What it holds |
| --- | --- |
| `src/core/` | Every decision. Pure: no Obsidian imports except type-only ones, no filesystem. Every file has a test named after it. |
| `src/pandoc.ts` | Running the pandoc you installed, and writing its files to a temporary folder. |
| `src/vault.ts` | What the core asks of the vault, answered from Obsidian (`obsidianVault`): where a link goes, an embedded note's text, a note's properties. And what a run reads before pandoc: the note as the editor has it, the vault's line breaks, where its images are, and the bibliography's keys. |
| `src/styles.ts` | The citation styles Zotero has installed, by title, for a settings tab to offer. |
| `src/index.ts` | Everything a plugin imports. |
| `src/modules.d.ts` | The declarations of the `.lua` and `.ttf` imports, which a plugin copies. |
| `pandoc/` | The Lua filters. |
| `fonts/` | Open Sans, for PDF. |
| `scripts/release.sh` | Makes a version, as [A new version](#a-new-version) says. The same file is in every plugin. |
| `scripts/pandoc-floor.sh` | The filter tests against older pandocs, to find the oldest that works. |
| `scripts/uses.mjs` | Which plugin imports each export, run as `node scripts/uses.mjs` with the plugins next to this folder. An export only one plugin imports, or none, is marked, as a candidate to move or go. |
| `tests/` | A test for each file in `src/core/`; `pandoc.test.ts`, which runs a real pandoc; `styles.test.ts`, on a styles folder it makes; `vault.test.ts`, on a folder it makes; `commonmark.test.ts`, which holds what is code to CommonMark's reference parser on generated notes; `platforms.test.ts`, finding pandoc and exporting from a folder whose name isn't ASCII, which CI also runs on Windows and macOS; and `conformance.test.ts`, which runs only on a vault you point it at. |
| `vitest.config.ts` | The `.lua` and `.ttf` imports for the tests, as a plugin's esbuild has them. |
| `flake.nix` | The pinned pandoc, as pandoc's static build, and the checks. |
| `.forgejo/workflows/newest-pandoc.yml` | Once a month, the filter tests against the newest pandoc, on Codeberg. |
| `docs/pipeline.md` | Every step from a note to pandoc's input, in order. |

How a link becomes a citation, form by form, is in Due Credit's
[`docs/citations.md`](https://codeberg.org/BW20/obsidian-due-credit/src/branch/main/docs/citations.md).

## Using it in a plugin

A plugin depends on it once, as a git dependency on the GitHub mirror, at one
commit, in `devDependencies`:
`npm install git+https://github.com/jorritvanderheide/obsidian-citation-core.git#<commit>`,
which npm writes as `"obsidian-citation-core":
"github:jorritvanderheide/obsidian-citation-core#<commit>"`. A clean checkout
of the plugin builds with it, which the plugin directory's review needs, and
so does the plugin's flake. To work on the core and a plugin at once, run
`npm install --no-save ../obsidian-citation-core` in the plugin.

The commit a plugin pins is always a tagged version, so its release notes can
say what changed since the last: [`CHANGELOG.md`](CHANGELOG.md) has each
version. This repository's checks have passed on that commit before it is
tagged, so a plugin doesn't run them again. A plugin that moves to a new one
carries what its users notice into its own changelog.

## Pandoc

The plugins run the pandoc you installed. The built-in pandoc, a WebAssembly
build a plugin downloaded for someone without one, is gone until people ask for
it.

- **Which pandoc runs** is the **Pandoc** setting (`pandocExecutable`): the
  pandoc on the PATH by default, or the path you give. `pandocFor` turns the
  setting into a `Pandoc`. Without one, the message says how to install it,
  including pandoc's zip file for a computer where you can't install programs.
- **It's asked its version first** (`pandocAge`). Below 3.1.1 it can't read a
  note at all, or has no `pandoc.json` for the filter, and `pandocFor` refuses
  it with `tooOldPandoc`. From 3.1.1 to
  3.6.3 it runs, but turns some citations into plain text, so every run comes
  with `oldPandoc` as the `Pandoc`'s `notice`, for the plugin to show. A version it can't read runs without a word.

The plugin bundles the source, so its esbuild needs `'.lua': 'text'` and
`'.ttf': 'binary'` loaders, and declarations for both as in
[`src/modules.d.ts`](src/modules.d.ts).

## Development

```sh
nix develop     # Node.js and the pandoc the tests expect (on a Mac, nixpkgs' pandoc)
npm install
npm run typecheck
npm run lint    # any warning fails it
npm test        # the filter tests need pandoc on the PATH
nix flake check # all three, against the pinned pandoc
```

`tests/pandoc.test.ts` runs the filters and the pipeline through a real pandoc,
and skips everything without pandoc. A PDF's tests are Due Credit's, with its
formats.

Citeproc's output changes between pandoc versions, so the expected results are
for one version, 3.13 (`TESTED_PANDOC`). This flake pins the same one as
pandoc's own static build for Linux, where CI runs. Move the two together.

Once a month, Codeberg runs `tests/pandoc.test.ts` against the newest pandoc
(`.forgejo/workflows/newest-pandoc.yml`), with `PANDOC_OTHER_VERSION=1`,
which skips the test that the pandoc is 3.13. A failure emails the
repository's owner. It's either citeproc formatting something differently,
which moving to the newer pandoc fixes, or a real break, which wants a fix in
the filters. It runs on Codeberg because GitHub turns off a scheduled
workflow after 60 days without a commit.

The oldest installed pandoc that works is 3.6.4 (`OLDEST_PANDOC`), found by
running the same file on each release with `scripts/pandoc-floor.sh`. Below
3.6.4, a key with a colon or a link to a heading stays text, and in 3.6.3 and
earlier a whole export can come out without its citations. From 3.6.4 on, only
the formatting differs. A change to a filter or to the way pandoc reads a note
(`reading` in `src/core/document.ts`) can move the floor, so run the script
again then, on the floor and the release before it.

### A new version

1. **Write the notes.** Rename `## Unreleased` in `CHANGELOG.md` to the new
   version. Before 1.0.0, a change in what a plugin's users get, or in what
   `src/index.ts` exports, raises the minor version, and anything else the
   patch.
2. **Bump it:** `npm version <x.y.z> --no-git-tag-version`, and the
   `npmDepsHash` in `flake.nix` that `nix flake check` then asks for.
3. **Push** the commit, and wait for CI on the GitHub mirror to pass on it,
   since the plugins don't run these checks again. Then tag it, without a
   `v`: `jj tag set <x.y.z> -r <commit>`, and `git push codeberg <x.y.z>`,
   since jj doesn't push tags. The tag reaches the GitHub mirror with it.
4. **In each plugin,** move the pin to the tagged commit (`npm install` at it,
   as the plugin's `docs/development.md` says), and write what its users
   notice under its own `## Unreleased`.

`scripts/release.sh <x.y.z> "<what the version is>"` does the first three,
from an empty working-copy change on top of the commits to release: it waits
for CI on the mirror before it tags. It stops before anything is pushed when a
check fails, or when the subject is 72 characters or more, the message or the
notes have a bare `@`, or `main` on Codeberg has moved. `--dry-run` goes as far
as the push, then puts everything back. The script is the same in every
plugin, which use it for their whole release.

### The conformance check

Pandoc has to read notes as its own markdown, because its CommonMark reader
doesn't know `[@key]` citations. But pandoc's markdown isn't quite Obsidian's.
To find where the two read your notes differently, run the conformance check on
a vault, or any folder of markdown:

```sh
VAULT=~/path/to/vault npx vitest run tests/conformance.test.ts
```

It lists every note whose blocks pandoc reads unlike CommonMark, and any text
the plugin would mistake for code, which would let a comment end up in the
export. It isn't part of the normal test run, because it needs notes.

## License

Copyright © 2026 Jorrit van der Heide. Licensed under the [EUPL-1.2](LICENSE).
Open Sans, in [`fonts/`](fonts), is under the
[SIL Open Font License 1.1](fonts/OFL.txt).
