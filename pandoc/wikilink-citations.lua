--- Turn Obsidian wikilinks into pandoc citations.
---
--- Due Credit writes a citation as `[[citekey]]` rather than `[@citekey]`.
--- That is a link, so inside the vault it resolves, opens the paper, previews
--- it on hover, and puts every use of a source into that source's backlinks,
--- which is the question a thesis asks of its own corpus. Outside the vault it
--- is not a citation yet. This is what makes it one.
---
--- - A page after `#`: `[[key#p. 12]]` cites page 12, as `[@key, p. 12]`
---   would. Obsidian shows it as "key > p. 12" and it is still a link to the
---   paper, so it stays in the backlinks.
--- - Or everything in the alias, around the key, the way pandoc writes it
---   around `@key`: `[[a|see a, p. 4, emphasis added]]` is
---   `[see @a, p. 4, emphasis added]`. A `-` against the key leaves the
---   author out, for a sentence that names them already: `[[a|-a, p. 4]]` is
---   `[-@a, p. 4]`.
--- - Or a page after the first comma of an alias that does not repeat the key,
---   the way Add page to citation adds one to a label you wrote:
---   `[[a|Marsh, p. 4]]`.
--- - Neighbouring citations share brackets: `[[a#p. 12]]; [[b#p. 3]]` is
---   "(A 2024, 12; B 2025, 3)", as `[@a, p. 12; @b, p. 3]` would be.
---
--- The Due Credit plugin bundles this and runs it. By hand, the order matters:
---
---   pandoc chapter.md \
---     --from=markdown+wikilinks_title_after_pipe \
---     --lua-filter=pandoc/wikilink-citations.lua \
---     --bibliography=Literature/library.bib \
---     --citeproc \
---     --output=chapter.docx
---
--- `--from` because pandoc does not read `[[...]]` as anything at all without
--- it, and the filter would have nothing to work on. The filter before
--- `--citeproc` because pandoc runs them in the order you write them, and
--- citeproc can only resolve citations that already exist when it runs.
---
--- This is the only place that decides what cites. A plugin says which
--- citations will be lost by running pandoc with this filter first, asking for
--- a report (`citation-report`), and gives it what only the vault knows:
--- each linked note's citation key (`citation-keys`). Both go through pandoc's
--- metadata, so the filter opens no file of its own for them: Lua opens files
--- by bytes, which can miss a temporary folder under a user name like Jörg on
--- Windows.

local keys = {}

--- Each linked note's citation key, by the linkpath its links use, from the
--- plugin: `[[Marsh (2024) The Quiet Archive]]` cites the key its note has.
local paper_keys = {}

--- The characters JavaScript's `trim` takes off, by code point, so a linkpath
--- here is the one the plugin names in `citation-keys`: `linkpathOf` in
--- `core/citations.ts`, trimmed in `core/prepare.ts`.
local SPACES = {}
for _, code in ipairs({ 0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0xA0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF }) do SPACES[code] = true end
for code = 0x2000, 0x200A do SPACES[code] = true end

--- Text without those characters at either end. Text that isn't UTF-8 is
--- trimmed of ASCII spaces only.
local function trim(text)
  local codes = {}
  local ok = pcall(function()
    for at, code in utf8.codes(text) do codes[#codes + 1] = { at = at, code = code } end
  end)
  if not ok then return (text:match('^%s*(.-)%s*$')) end
  local first, last = 1, #codes
  while first <= last and SPACES[codes[first].code] do first = first + 1 end
  while last >= first and SPACES[codes[last].code] do last = last - 1 end
  if first > last then return '' end
  local stop = last < #codes and codes[last + 1].at - 1 or #text
  return text:sub(codes[first].at, stop)
end

--- A link's linkpath, as the plugin names it: without a heading or block
--- reference, and trimmed.
local function linkpath_of(target)
  return trim((target:gsub('[#^].*$', '')))
end

--- Whether the plugin asked for a report for its check, and what goes in it:
--- every wikilink turned into words, with the key it was read as.
local report_wanted = false
local lost = {}

--- Whether `keys` holds every key there is: not once a bibliography is something
--- other than a .bib, or one that could not be read, since then an unknown key
--- may still be an entry.
local every_key = true

--- Every entry key in a .bib file.
---
--- Read rather than guessed, and this is the whole of the filter's judgement.
--- Every wikilink in a vault is a link: to a paper, to a concept note, to
--- yesterday's daily note. Only the ones naming an entry in the bibliography
--- are citations. Without this check a link to your own writing would come out
--- as a citation to a work that does not exist, and citeproc would either drop
--- it or print a bracketed question mark into the middle of a sentence.
local function read_bib(path)
  local extension = path:lower():match('%.(%w+)$')
  if extension ~= 'bib' and extension ~= 'bibtex' then every_key = false end
  local file = io.open(path, 'r')
  if not file then
    every_key = false
    io.stderr:write("Couldn't open the bibliography at " .. path .. ". Check that the file is there and can be read.\n")
    return
  end
  -- The whole file, since an entry can have its key on the line after the
  -- brace, as pandoc reads it. A byte order mark is no part of the first line.
  local text = file:read('a')
  file:close()
  text = '\n' .. (text:gsub('^\239\187\191', ''))
  -- `@article{key,` and every other entry type. Anything inside a field cannot
  -- match, because the @ has to open a line, after spaces or tabs at most.
  for key in text:gmatch('\n[ \t]*@%w+%s*[{(]%s*([^,%s]+)%s*,') do keys[key] = true end
end

--- The keys of the bibliographies pandoc was given, however they were given.
---
--- A plugin reads them and passes them as `bibliography-keys`, so nothing here
--- opens a file: Lua opens one by its bytes, which on Windows can miss a file
--- under a user folder like Jörg's. Without them, as in a run by hand, the
--- files are read here. `--bibliography=x` sets the `bibliography` field,
--- and so does a `bibliography:` line in the document's own front matter.
--- Either can be one path or a list, so both shapes are unwrapped here rather
--- than at the call site.
---
--- The plugin's keys, its key map and its request for a report go again once
--- read: nothing of them belongs in the document. Its keys and key map are
--- JSON written as hexadecimal, since metadata is read as Markdown, which
--- would make `a--b` a dash and `*a*` emphasis, and a run of hexadecimal
--- digits is one word.
local function load(meta)
  local function decoded(field)
    if not meta[field] then return nil end
    local hex = pandoc.utils.stringify(meta[field])
    local text = hex:gsub('%x%x', function(pair) return string.char(tonumber(pair, 16)) end)
    local ok, value = pcall(pandoc.json.decode, text, false)
    return ok and type(value) == 'table' and value or nil
  end

  -- The keys the plugin read from the bibliographies, so no file is opened
  -- here; without them, as in a run by hand, the files themselves.
  local given = decoded('bibliography-keys')
  local bibliography = meta.bibliography
  if given then
    for _, key in ipairs(given) do
      if type(key) == 'string' then keys[key] = true end
    end
  elseif bibliography then
    -- In pandoc 3 a list of them is a List, not the MetaList of pandoc 2.
    if bibliography.t == 'MetaList' or pandoc.utils.type(bibliography) == 'List' then
      for _, entry in ipairs(bibliography) do read_bib(pandoc.utils.stringify(entry)) end
    else
      read_bib(pandoc.utils.stringify(bibliography))
    end
  end

  for linkpath, key in pairs(decoded('citation-keys') or {}) do
    if type(linkpath) == 'string' and type(key) == 'string' then paper_keys[trim(linkpath)] = key end
  end
  report_wanted = meta['citation-report'] ~= nil
  meta['citation-keys'] = nil
  meta['bibliography-keys'] = nil
  meta['citation-report'] = nil
  return meta
end

--- The citation key a wikilink target names, or nil when it names none.
---
--- Obsidian writes the target three ways depending on a setting nobody
--- remembers choosing: bare, with the folder in front, and occasionally with
--- the extension. A heading or block reference can follow. All of them are the
--- same paper, so all of them are the same citation.
---
--- A leading `@` is dropped too: the Citations plugin and many templates name a
--- literature note `@key`, so their links are `[[@key]]`, and those are the
--- same citation as well.
---
--- A key can have a slash in it, which reads as a folder: `[[jones/2019]]`. So
--- the whole path is tried as a key first, and the name after the folder only
--- when the whole path isn't one.
local function key_of(target)
  -- Trimmed as the linkpath is, so `[[ marsh2024 ]]` is marsh2024's.
  local path = linkpath_of(target)
  local whole = path:gsub('%.md$', ''):gsub('^@', '')
  if keys[whole] then return whole end
  local name = path:match('([^/]+)$') or path
  return (name:gsub('%.md$', ''):gsub('^@', ''))
end

--- Whether a link still means anything once the vault is behind you.
---
--- In a markdown link, a scheme means something outside this document knows
--- how to resolve it: a reader can follow `https:`, and their machine can
--- follow `zotero:`. A `#` means somewhere in the exported document itself, by
--- the ID pandoc gives it. Everything else points at a file in the vault, which
--- the export does not have and will never have. So does every wikilink, even
--- with a colon in it, since a note's name never has one and a key can:
--- `[[smith:2017]]` is a citation, not an address. A wikilink to a heading is
--- the note's too, for the person who wrote it.
local function reachable(el, target)
  if el.classes:includes('wikilink') then return false end
  return target:match('^%a[%w+.-]*:') ~= nil or target:sub(1, 1) == '#'
end

--- Locator terms, so a heading or a label is read as a page only when it is
--- one: `[[key#p. 12]]` cites page 12, `[[key#Claim]]` is just the paper's
--- Claim heading, and `[[key|Smith, Jones]]` is just a label.
---
--- Every abbreviation Better BibTeX writes is here, with the plurals and the
--- full words someone might type. Add page to citation reads labels by the
--- same words, as `LOCATOR_TERMS` in `src/core/writing.ts`, and
--- `tests/writing.test.ts` holds the two to one list.
local LOCATOR_TERMS = {}
for term in ([[
  p. pp. page pages
  ch. chap. chapter subch. subchapter
  sec. section subsec. subsection
  para. paragraph subpara. subparagraph
  fig. figure col. column l. ll. line
  n. note vol. volume no. issue
  art. article op. opus pt. part r. rule
  vrs. verse sv. sch. schedule tit. title
  book folio
]]):gmatch('%S+') do LOCATOR_TERMS[term] = true end

--- The text as a locator, trimmed, or nil when it is not one.
local function as_locator(text)
  local ref = text:gsub("^%s+", ""):gsub("%s+$", "")
  if ref:match("^%d") or ref:match("^§") then return ref end
  local term = ref:match("^(%a+%.?)")
  if term and LOCATOR_TERMS[term:lower()] then return ref end
  return nil
end

--- The page in a link's heading reference, or nil when it names none.
--- Block references (`#^id`) and real headings are not pages.
local function locator_of(target)
  local ref = target:match("#([^#^][^#]*)$")
  if not ref then return nil end
  return as_locator(ref)
end

--- The page after the first comma of an alias, or nil when what follows it is
--- not one. The first comma rather than the last, so `Marsh, pp. 4, 6` keeps
--- both pages.
local function labelled(alias)
  local rest = alias:match(",(.*)$")
  return rest and as_locator(rest) or nil
end

--- The prefix and suffix an alias spells out around the key, or nil when it
--- spells none.
---
--- A citation can have everything around the key in its alias, as pandoc
--- writes it around `@key`: `[[a|see a, p. 4, emphasis added]]` is
--- `[see @a, p. 4, emphasis added]`. Text before the key is the prefix and
--- text after it the suffix, where citeproc finds the page just as it does in
--- pandoc's own syntax. Only an alias that repeats the key as a word counts:
--- any other is what Obsidian shows, and nothing more.
local function spelled(alias, key)
  local from = 1
  while true do
    local s, e = alias:find(key, from, true)
    if not s then return nil end
    -- An `@` against the key is pandoc's habit, and says nothing more. A `-`
    -- against either leaves the author out, as it does before `@key`.
    local start = s
    if alias:sub(start - 1, start - 1) == '@' then start = start - 1 end
    local suppressed = alias:sub(start - 1, start - 1) == '-'
    if suppressed then start = start - 1 end
    local before = start == 1 or alias:sub(start - 1, start - 1):match('%s')
    local after = e == #alias or alias:sub(e + 1, e + 1):match('[%s,;]')
    if before and after then
      return alias:sub(1, start - 1):gsub('^%s+', ''):gsub('%s+$', ''), (alias:sub(e + 1):gsub('%s+$', '')), suppressed
    end
    from = s + 1
  end
end

--- One link: a citation, a link, or the words it was made of.
---
--- `readCitation` in `src/core/writing.ts` repeats how this reads a link's
--- label, with `key_of`, `spelled`, `labelled` and `locator_of`, for Due Credit
--- to show a citation in the note. Change one and the other follows, and
--- `tests/pandoc.test.ts` holds the two to one table.
---
--- `NormalCitation` rather than `AuthorInText`, because `[[key]]` stands in a
--- sentence where `[@key]` would, and nothing in the link says whether the
--- author was named in the prose. Anyone wanting "as Okafor (2019) argues" can
--- still write `@key` by hand; pandoc reads that already.
---
--- A link to one of your own notes is unwrapped rather than kept, because a
--- link is a promise that something is at the other end. In the vault there is.
--- In a Word file handed to a supervisor there is a dead reference to a path on
--- your laptop, and the reader finds that out by clicking it. The words stay,
--- which is all the sentence needed from it: whether that is the note's name or
--- a label you wrote, it is what you chose to have on the page. Without a label
--- the name is enough, so `[[Other note#Section]]` is "Other note"; a link
--- within the note, `[[#Section]]`, is the heading's.
local function link(el)
  -- In a table cell Obsidian writes the alias's pipe as `\|`, and pandoc keeps
  -- the backslash at the end of the target. No note's name ends in one.
  local target = el.target:gsub('\\$', '')
  -- What a reader can follow stays a link, even when its last part names a
  -- paper: `https://github.com/x/smith2020` is a web page.
  if reachable(el, target) then return nil end
  local linkpath = linkpath_of(target)
  local name = key_of(target)
  local key = paper_keys[linkpath] or name
  if keys[key] then
    -- Without an alias the link's words are its target.
    local alias = pandoc.utils.stringify(el.content)
    local prefix, suffix, suppressed
    if alias ~= target then
      prefix, suffix, suppressed = spelled(alias, key)
      -- A link to a note named otherwise can spell out the note's name,
      -- `[[Marsh (2024)|see Marsh (2024), p. 4]]`, and still cite its key.
      if prefix == nil and name ~= key then prefix, suffix, suppressed = spelled(alias, name) end
      -- A key with a slash is a folder and a name to Obsidian, and a label
      -- names the note without its folder: `[[jones/2019|-2019]]`.
      if prefix == nil and name == key and key:find('/', 1, true) then
        prefix, suffix, suppressed = spelled(alias, key:match('([^/]+)$'))
      end
    end
    local citation = pandoc.Citation(key, suppressed and 'SuppressAuthor' or 'NormalCitation')

    -- What the alias says wins over a page after `#`: it is the one Obsidian
    -- shows. An alias that does not repeat the key can still carry a page.
    if prefix == nil and alias ~= target then
      local page = labelled(alias)
      if page then suffix = ', ' .. page end
    end
    local locator = locator_of(target)
    if (suffix == nil or suffix == '') and locator then suffix = ', ' .. locator end

    local text = (suppressed and '-@' or '@') .. key
    if prefix and prefix ~= '' then
      citation.prefix = pandoc.Inlines(prefix)
      text = prefix .. ' ' .. text
    end
    if suffix and suffix ~= '' then
      citation.suffix = pandoc.Inlines(suffix)
      text = text .. suffix
    end
    return pandoc.Cite({ pandoc.Str(text) }, { citation })
  end

  if el.classes:includes('wikilink') then table.insert(lost, { target = linkpath, key = key }) end
  if pandoc.utils.stringify(el.content) == el.target then
    local page, ref = target:match('^([^#]*)#?(.*)$')
    return pandoc.Inlines(page ~= '' and page or (ref:gsub('^%^', '')))
  end
  return el.content
end

--- The report for the plugin's check, when it asked for one: the wikilinks
--- turned into words, and every key read, so it can say which key a missing
--- one most likely was. In the document's metadata, as JSON, which the check
--- reads from pandoc's own JSON output.
local function report(doc)
  if not report_wanted then return nil end
  local all = {}
  for key in pairs(keys) do table.insert(all, key) end
  table.sort(all)
  doc.meta['citation-report'] = pandoc.json.encode({ lost = lost, keys = all })
  return doc
end

--- An in-text citation that swallowed the wikilink after it, given back.
---
--- Pandoc reads a bracket right after `@key` as that citation's locator,
--- before it reads wikilinks, so `As @a [[b]] argues` has `[b]` as the
--- suffix of `@a` and would export as "As A (2024[b]) argues". The citation's
--- words are still as written, `@a [[b]]`: when they are the key and one
--- wikilink, the suffix goes, and the wikilink is read again, for the `Link`
--- pass to make a citation or words. `@a [p. 4]` keeps its page.
local function unswallow(cite)
  local citation = cite.citations[1]
  if #cite.citations ~= 1 or citation.mode ~= 'AuthorInText' then return nil end
  local key, wikilink = pandoc.utils.stringify(cite.content):match('^(@%S+)%s+(%[%[.-%]%])$')
  if not key then return nil end
  citation.suffix = pandoc.Inlines({})
  local read = pandoc.read(wikilink, 'markdown+wikilinks_title_after_pipe').blocks[1]
  local out = pandoc.Inlines({ pandoc.Cite({ pandoc.Str(key) }, { citation }), pandoc.Space() })
  out:extend(read and read.content or { pandoc.Str(wikilink) })
  return out
end

--- A bare `@word` that names no entry, given back as the words it was.
---
--- Pandoc reads `@jack` as an in-text citation wherever it stands, so a handle
--- in somebody's prose, or in a passage they quoted, came out as "(jack?)".
--- Only when the filter knows every key, though: from a bibliography it can't
--- read, `@jack` may be an entry, and citeproc is left to say. In brackets,
--- `[@typo]` was meant as a citation, and stays one.
---
--- A pandoc-crossref label, `@fig:sales` or `@Tbl:results`, stays too: a
--- user's `--filter pandoc-crossref` runs after this one, and turns it into
--- "Figure 1" only when it is still a citation.
local CROSSREF = { fig = true, tbl = true, eq = true, sec = true, lst = true }

local function unknown(cite)
  local citation = cite.citations[1]
  if not every_key or #cite.citations ~= 1 or citation.mode ~= 'AuthorInText' or keys[citation.id] then return nil end
  local prefix = citation.id:match('^(%a+):')
  if prefix and CROSSREF[prefix:lower()] then return nil end
  return cite.content
end

--- Whether an inline is a citation that can share brackets with its neighbour.
--- Anything in brackets, with its author or without, but never an in-text
--- citation, so "Marsh (2024) argues", written as `@key`, is never pulled
--- into the parentheses next to it.
local function groupable(el)
  if el == nil or el.t ~= "Cite" then return false end
  for _, citation in ipairs(el.citations) do
    if citation.mode == "AuthorInText" then return false end
  end
  return true
end

--- What may stand between two citations that belong together: spaces, a line
--- break, and at most one `;`, the separator pandoc itself uses.
local function separator(el)
  return el.t == "Space" or el.t == "SoftBreak" or (el.t == "Str" and el.text == ";")
end

--- Neighbouring citations become one: `[[a#p. 12]]; [[b#p. 3]]` exports as
--- "(A 2024, 12; B 2025, 3)", the way `[@a, p. 12; @b, p. 3]` would.
local function group(inlines)
  local out = pandoc.Inlines({})
  local i = 1
  while i <= #inlines do
    local cite = inlines[i]
    local j = i + 1
    if groupable(cite) then
      while true do
        local k, semicolons = j, 0
        while inlines[k] and separator(inlines[k]) do
          if inlines[k].t == "Str" then semicolons = semicolons + 1 end
          k = k + 1
        end
        if semicolons > 1 or not groupable(inlines[k]) then break end
        local citations = pandoc.List({})
        citations:extend(cite.citations)
        citations:extend(inlines[k].citations)
        local content = pandoc.Inlines({})
        content:extend(cite.content)
        content:extend({ pandoc.Str(";"), pandoc.Space() })
        content:extend(inlines[k].content)
        cite = pandoc.Cite(content, citations)
        j = k + 1
      end
    end
    out:insert(cite)
    i = j
  end
  return out
end

-- Six passes, in this order, and not one filter with all of them in it: a
-- single filter walks inlines before it reaches the metadata, so every link
-- would be tested against a bibliography that had not been read yet, and a
-- wikilink an in-text citation swallowed is given back before links are read,
-- and before an unknown `@word` it was swallowed by goes back to its words.
-- The report comes last, once every link is read.
return {
  { Meta = load },
  { Cite = unswallow },
  { Cite = unknown },
  { Link = link },
  { Inlines = group },
  { Pandoc = report },
}
