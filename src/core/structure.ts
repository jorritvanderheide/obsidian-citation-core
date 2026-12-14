// The note's shape as pandoc should read it: footnotes written the way
// pandoc reads them, and the leading H1 as the title, with the headings under
// it promoted.

import { outsideCode, segments } from './code';

// A footnote's label, as in `[^label]`, and a line that defines one.
export const FOOTNOTE = /\[\^([^[\]\n]+)\]/g;
const DEFINITION = /^ {0,3}\[\^([^[\]\n]+)\]:/;
// A label as CommonMark matches it: without regard to case or spacing.
const normal = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The footnotes as pandoc reads them, which is not always as Obsidian does.
 *
 * Obsidian follows CommonMark, where a definition can come right after a line
 * of text, a label can have spaces, `[^X]` is the note `[^x]` defines, and a
 * label defined twice is the first definition. Pandoc takes the first two for
 * text, the third for another note, and the fourth for the last definition.
 * So a definition gets a blank line before it, every reference the spelling
 * of the definition it points at, with a `-` for each run of spaces, and a
 * second definition of a label a name no reference has, which pandoc leaves
 * out, and names in a warning. A label pandoc reads already is kept, and a
 * reference to no definition is left as written.
 */
export function footnotes(text: string): string {
	// Every definition on a line of its own, after a blank line.
	const spaced = outsideCode(text, (prose) => prose.replace(/(?<=^[ \t]*\S[^\n]*\n)(?= {0,3}\[\^[^[\]\n]+\]:)/gm, '\n'), false);

	// The name each label goes by, from its first definition.
	const names = new Map<string, string>();
	const taken = new Set<string>();
	const unique = (base: string) => {
		let name = base;
		for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;
		taken.add(name);
		return name;
	};
	for (const segment of segments(spaced, false)) {
		if (segment.code) continue;
		for (const line of segment.text.split('\n')) {
			const label = DEFINITION.exec(line)?.[1];
			if (label !== undefined && !names.has(normal(label))) names.set(normal(label), unique(label.trim().replace(/\s+/g, '-').replace(/\^/g, '-')));
		}
	}
	if (names.size === 0) return spaced;

	const defined = new Set<string>();
	return outsideCode(spaced, (prose) =>
		prose.replace(FOOTNOTE, (footnote: string, label: string, at: number, whole: string) => {
			const name = names.get(normal(label));
			if (name === undefined) return footnote;
			const start = whole.lastIndexOf('\n', at - 1) + 1;
			const definition = whole[at + footnote.length] === ':' && /^ {0,3}$/.test(whole.slice(start, at));
			if (definition && defined.has(name)) return `[^${unique(`${name}-duplicate`)}]`;
			if (definition) defined.add(name);
			return `[^${name}]`;
		}),
	);
}

export const LEADING_H1 = /^(?:[ \t]*\r?\n)*# +(.+?)(?:[ \t]+#+)?[ \t]*(?:\r?\n|$)/;

/**
 * The title the note opens with, and the note under it with its headings
 * promoted.
 *
 * An H1 on the first line is the title: it is what the note looks like it is
 * called, and it leaves the body for the document's title block. Under it,
 * `## Section` is a top-level section of the document, so every heading moves
 * up one level. Not when an H1 is left in the body, though: a note that uses H1
 * for its own sections has already said what its top level is, and promoting
 * would merge its `##` into them.
 *
 * Here rather than pandoc's `--shift-heading-level-by`, which also demotes the
 * References heading citeproc adds afterwards.
 */
export function liftHeadings(text: string): { title: string | null; body: string } {
	const match = LEADING_H1.exec(text);
	const title = match?.[1]?.trim() || null;
	const body = match ? text.slice(match[0].length) : text;

	const hasH1 = segments(body, false).some((segment) => !segment.code && /^#(?:[ \t]|$)/m.test(segment.text));
	if (hasH1) return { title, body };

	return { title, body: outsideCode(body, (prose) => prose.replace(/^#(#{1,5})(?=[ \t]|$)/gm, '$1'), false) };
}
