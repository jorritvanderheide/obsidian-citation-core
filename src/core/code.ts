// What in a note is code, or math, as CommonMark and pandoc find it: the
// one thing every other step asks first, since in code a `%%`, a `#tag` or a
// link is only characters.

/** A run of the note that is code, or that is not. */
export interface Segment {
	code: boolean;
	text: string;
}

/**
 * What a line of the note is, as CommonMark's blocks have it: the opening line
 * of a fenced block, a line inside one, a line whose spans are read, or any
 * other line. Spans are read across the lines that share a `unit`: those of a
 * paragraph, and those of an HTML or indented code block up to a blank line.
 */
type LineKind = 'fence' | 'in fence' | 'inline' | 'other';

// CommonMark's block starts, on a line from where its containers end.
const FENCE = /^(`{3,})(?=[^`]*$)|^(~{3,})/;
const CLOSING_FENCE = /^(`{3,}|~{3,})[ \t]*$/;
const ATX_HEADING = /^#{1,6}(?:[ \t]|$)/;
const SETEXT_UNDERLINE = /^(?:=+|-+)[ \t]*$/;
const LIST_MARKER = /^(?:[*+-]|(\d{1,9})[.)])(?=[ \t]|$)/;
// The HTML blocks: each kind's start, and its end, on a line of its own or,
// for the last two, at a blank line. The last kind cannot interrupt a
// paragraph.
const HTML_TAG = String.raw`(?:<[A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:[^"'=<>\x60\s]+|'[^']*'|"[^"]*"))?)*\s*\/?>|<\/[A-Za-z][A-Za-z0-9-]*\s*>)`;
const HTML_BLOCKS: [RegExp, RegExp | null][] = [
	[/^<(?:script|pre|textarea|style)(?:\s|>|$)/i, /<\/(?:script|pre|textarea|style)>/i],
	[/^<!--/, /-->/],
	[/^<\?/, /\?>/],
	[/^<![A-Za-z]/, />/],
	[/^<!\[CDATA\[/, /\]\]>/],
	[/^<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|section|search|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?:\s|\/?>|$)/i, null],
	[new RegExp(`^${HTML_TAG}\\s*$`), null],
];
// A line that started a block of its own before the core read CommonMark's
// blocks, and still breaks a span in an HTML block, as it did then.
const BLOCK_START = /^ {0,3}(?:#{1,6}(?:[ \t]|$)|>|[-*+][ \t]|\d{1,9}[.)][ \t]|\|)/;

/** A line with each tab as the spaces up to the next multiple of four, as CommonMark counts columns. */
/**
 * For each place in a line, whether the line from there on is a thematic
 * break: three or more of one of `*`, `_` or `-`, with only spaces or tabs
 * between and after. Worked out once per line, from its end, because a list nested once
 * per `* ` asks at every level, and testing the rest of the line each time made
 * a long line quadratic.
 */
function thematicBreaks(line: string): boolean[] {
	const out = new Array<boolean>(line.length + 1).fill(false);
	let mark: string | null = null;
	let count = 0;
	let mixed = false;
	for (let at = line.length - 1; at >= 0; at--) {
		const char = line[at]!;
		if (char === ' ' || char === '\t') continue;
		if (char === '*' || char === '_' || char === '-') {
			if (mark === null) mark = char;
			if (char !== mark) mixed = true;
			count++;
			out[at] = !mixed && count >= 3;
		} else {
			mixed = true;
		}
	}
	return out;
}

function columns(line: string): string {
	let out = '';
	for (const char of line) out += char === '\t' ? ' '.repeat(4 - (out.length % 4)) : char;
	return out;
}

/**
 * Every line of the note read into CommonMark's blocks, as commonmark.js reads
 * them: quotes and list items, with lazy lines, around fenced and indented
 * code, HTML, headings and paragraphs. Only as far as telling code from text
 * needs, so a list is only its items, and a table row, which a span cannot
 * cross, is read on its own, as in GitHub's Markdown.
 */
export function lineKinds(lines: string[]): { kind: LineKind; unit: number }[] {
	type Container = { quote: true } | { quote: false; width: number; content: boolean };
	type Leaf = { kind: 'paragraph'; unit: number } | { kind: 'fence'; char: string; length: number } | { kind: 'indented'; unit: number } | { kind: 'html'; end: RegExp | null; unit: number };
	const open: Container[] = [];
	let leaf: Leaf | null = null;
	let units = 0;

	return lines.map((raw) => {
		const line = columns(raw.replace(/\r?\n$/, ''));
		let offset = 0;
		// Where the spaces from `offset` end. Remembered, because `offset` only
		// moves on along a line, and scanning the same run of spaces again for
		// every container a deep list has open made a line quadratic.
		let scannedFrom = -1;
		let scannedTo = -1;
		const nonspace = () => {
			if (offset >= scannedFrom && offset <= scannedTo) return scannedTo;
			let at = offset;
			while (line[at] === ' ') at++;
			scannedFrom = offset;
			scannedTo = at;
			return at;
		};
		let breaks: boolean[] | null = null;
		const thematic = (at: number) => (breaks ??= thematicBreaks(line))[at] === true;
		// Blank from where the containers matched so far end: `>` alone is a blank
		// line in a quote.
		const blank = () => nonspace() >= line.length;

		// The containers the line continues.
		let matched = 0;
		for (const container of open) {
			const at = nonspace();
			if (container.quote) {
				if (at - offset > 3 || line[at] !== '>') break;
				offset = line[at + 1] === ' ' ? at + 2 : at + 1;
			} else if (blank()) {
				if (!container.content) break;
				offset = at;
			} else {
				if (at - offset < container.width) break;
				offset += container.width;
			}
			matched++;
		}
		const all = matched === open.length;

		// The leaf it continues, when it is in every container that leaf is in.
		if (all && leaf?.kind === 'fence') {
			const at = nonspace();
			const closing = CLOSING_FENCE.exec(line.slice(at));
			if (at - offset <= 3 && closing && closing[1]![0] === leaf.char && closing[1]!.length >= leaf.length) leaf = null;
			return { kind: 'in fence', unit: units++ };
		}
		// An HTML or indented code block is read for spans, as pandoc reads
		// Markdown in HTML, and as the core read both before it knew them: as
		// text, one lone `%%` would hide the rest of the note. A blank line
		// breaks them, and in HTML so does a line that looks like a block.
		if (all && ((leaf?.kind === 'indented' && (blank() || nonspace() - offset >= 4)) || (leaf?.kind === 'html' && !(blank() && leaf.end === null)))) {
			if (blank()) {
				leaf.unit = units++;
				return { kind: 'other', unit: units++ };
			}
			if (leaf.kind === 'html' && BLOCK_START.test(raw)) leaf.unit = units++;
			const unit = leaf.unit;
			if (leaf.kind === 'html' && leaf.end?.test(line)) leaf = null;
			return { kind: 'inline', unit };
		}
		// Any other leaf has ended, and so has a paragraph at a blank line. One
		// that goes on, in every container or lazily, a block start can still
		// interrupt.
		if (leaf !== null && (leaf.kind !== 'paragraph' || blank())) leaf = null;
		const inParagraph = () => leaf?.kind === 'paragraph';
		// Whether a block start would interrupt the paragraph in the innermost
		// container, which it may only do as CommonMark allows.
		const interrupting = () => all && inParagraph();
		const start = () => {
			open.length = matched;
			leaf = null;
			const inner = open[open.length - 1];
			if (inner && !inner.quote) inner.content = true;
		};
		for (;;) {
			const at = nonspace();
			const rest = line.slice(at);
			if (at - offset >= 4) {
				if (inParagraph() || blank()) break;
				start();
				leaf = { kind: 'indented', unit: units++ };
				return { kind: 'inline', unit: leaf.unit };
			}
			if (rest[0] === '>') {
				start();
				open.push({ quote: true });
				matched = open.length;
				offset = line[at + 1] === ' ' ? at + 2 : at + 1;
				continue;
			}
			if (ATX_HEADING.test(rest)) {
				start();
				return { kind: 'inline', unit: units++ };
			}
			const fence = FENCE.exec(rest);
			if (fence) {
				start();
				const marker = fence[1] ?? fence[2]!;
				leaf = { kind: 'fence', char: marker[0]!, length: marker.length };
				return { kind: 'fence', unit: units++ };
			}
			const html = HTML_BLOCKS.findIndex(([opening], kind) => opening.test(rest) && (kind < 6 || !inParagraph()));
			if (html !== -1) {
				start();
				const end = HTML_BLOCKS[html]![1];
				const unit = units++;
				if (!end?.test(rest)) leaf = { kind: 'html', end, unit };
				return { kind: 'inline', unit };
			}
			if (interrupting() && SETEXT_UNDERLINE.test(rest)) {
				leaf = null;
				return { kind: 'other', unit: units++ };
			}
			if (thematic(at)) {
				start();
				return { kind: 'other', unit: units++ };
			}
			// A list item, which can interrupt a paragraph only when it has
			// something in it, and when numbered, only from 1.
			const item = LIST_MARKER.exec(rest);
			const after = item ? line.slice(at + item[0].length) : '';
			const empty = after.trim() === '';
			if (item && !(interrupting() && (empty || (item[1] !== undefined && Number(item[1]) !== 1)))) {
				const spaces = /^ */.exec(after)![0].length;
				const padding = item[0].length + (spaces >= 5 || spaces < 1 || empty ? 1 : spaces);
				start();
				open.push({ quote: false, width: at - offset + padding, content: false });
				matched = open.length;
				offset = Math.min(at + padding, line.length);
				continue;
			}
			break;
		}

		if (blank()) {
			open.length = matched;
			leaf = null;
			return { kind: 'other', unit: units++ };
		}
		if (!inParagraph()) start();
		const paragraph = leaf ?? { kind: 'paragraph', unit: units++ };
		leaf = paragraph;
		if (!/^\|/.test(line.slice(nonspace()))) return { kind: 'inline', unit: paragraph.unit };
		// A table row is read on its own, and so is what follows it.
		const unit = units++;
		paragraph.unit = units++;
		return { kind: 'inline', unit };
	});
}

/**
 * The note cut into code and everything else, which concatenate back to it.
 *
 * Code is a fenced block, and with `inline` also a backtick span. Headings want
 * fences only, so that what is not code is always whole lines. Each fenced
 * block is a segment of its own, opening line first.
 *
 * What is a fenced block is read as CommonMark reads it, quotes, list items
 * and their lazy lines included, because every mistake there is a comment
 * kept: a fence indented four spaces past its container is no fence, a
 * closing fence is indented three at most, and a block ends with the quote or
 * the list item it is in, closed or not. `tests/commonmark.test.ts` holds it
 * to commonmark.js.
 *
 * A span can cross a line break, within a paragraph: read line by line, its
 * closing backtick would open a span on the next line, and a comment after it
 * would count as code and be kept. So spans are read over the lines of a
 * paragraph together, and never into the next block. A heading's spans are
 * read on its line. An HTML block's are read as in a paragraph, since pandoc
 * reads Markdown in it, and so are an indented code block's, which is text
 * here: a `%%` in its backticks stays, as Obsidian shows it.
 */
export function segments(text: string, inline = true): Segment[] {
	const out: Segment[] = [];
	const push = (code: boolean, part: string) => {
		if (part === '') return;
		const last = out[out.length - 1];
		if (last && last.code === code) last.text += part;
		else out.push({ code, text: part });
	};

	// The lines of the paragraph being read, for spans that cross a line break.
	let paragraph = '';
	let unit = -1;
	const flush = () => {
		spans(paragraph, push);
		paragraph = '';
	};
	const lines = text.split(/(?<=\n)/);
	lineKinds(lines).forEach(({ kind, unit: next }, i) => {
		const line = lines[i]!;
		if (kind !== 'inline' || next !== unit) flush();
		unit = next;
		if (kind === 'fence') {
			// A segment of its own, even right after another block, so that a
			// block can be told by its opening line.
			out.push({ code: true, text: line });
		} else if (kind === 'in fence') push(true, line);
		else if (kind === 'inline' && inline) paragraph += line;
		else push(false, line);
	});
	flush();
	return out;
}

/**
 * A paragraph's lines, with its backtick spans marked as code. An unmatched run of
 * backticks is text, and so is a backtick escaped with `\`, though the rest of
 * its run can still open a span, as in CommonMark.
 */
function spans(line: string, push: (code: boolean, part: string) => void): void {
	let start = 0;
	let i = 0;
	while (i < line.length) {
		if (line[i] !== '`') {
			i++;
			continue;
		}
		let slashes = 0;
		while (i - slashes > start && line[i - slashes - 1] === '\\') slashes++;
		if (slashes % 2 === 1) {
			i++;
			continue;
		}
		let n = 0;
		while (line[i + n] === '`') n++;

		// The span closes on a run of exactly as many backticks.
		const run = '`'.repeat(n);
		let close = -1;
		let j = i + n;
		while ((j = line.indexOf(run, j)) !== -1) {
			if (line[j + n] !== '`') {
				close = j;
				break;
			}
			while (line[j] === '`') j++;
		}

		if (close === -1) {
			i += n;
			continue;
		}
		push(false, line.slice(start, i));
		push(true, line.slice(i, close + n));
		i = start = close + n;
	}
	push(false, line.slice(start));
}

/** Apply `change` to everything that is not code. */
export function outsideCode(text: string, change: (prose: string) => string, inline = true): string {
	return segments(text, inline)
		.map((segment) => (segment.code ? segment.text : change(segment.text)))
		.join('');
}


/** Not after an odd run of backslashes, which escapes what follows. */
const UNESCAPED = String.raw`(?<!(?<!\\)(?:\\\\)*\\)`;

/** A character of `$…$` on one line: anything but `$`, or what a backslash escapes. */
const IN_LINE = String.raw`(?:[^$\\\n]|\\[^\n])`;

/**
 * Math, `$$…$$` or `$…$`, which looks like Markdown and isn't, found as pandoc
 * finds it. A `$` that a backslash escapes opens and closes nothing, and
 * neither kind runs past a blank line. `$…$` holds one line break at most,
 * starts and ends on something other than a space, and isn't math when a
 * digit follows it: `$5 and $6`.
 */
export const MATH = new RegExp(
	String.raw`(${UNESCAPED}\$\$(?:(?!\n[ \t]*\n)[^\\]|\\[^\n])*?\$\$|${UNESCAPED}\$(?=\S)${IN_LINE}*?(?:\n${IN_LINE}*?)?(?:[^\s$\\]|\\[^\n])\$(?!\d))`,
);

/** Prose without its math changed, the way `outsideCode` leaves code. */
export function outsideMath(prose: string, change: (text: string) => string): string {
	return prose
		.split(MATH)
		.map((part, at) => (at % 2 === 1 ? part : change(part)))
		.join('');
}
