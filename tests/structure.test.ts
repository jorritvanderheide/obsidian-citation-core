import { describe, expect, it } from 'vitest';
import { footnotes, liftHeadings } from '../src/core/structure';

describe('footnotes', () => {
	it('puts a blank line before a definition right after a line of text', () => {
		expect(footnotes('Text.[^1]\n[^1]: Below.\n[^2]: Next.\n')).toBe('Text.[^1]\n\n[^1]: Below.\n\n[^2]: Next.\n');
		expect(footnotes('Text.[^1]\r\n[^1]: Below.\r\n')).toBe('Text.[^1]\r\n\n[^1]: Below.\r\n');
		expect(footnotes('Text.[^1]\n\n[^1]: Below.\n')).toBe('Text.[^1]\n\n[^1]: Below.\n');
	});

	it('matches a reference to its definition without regard to case or spacing', () => {
		expect(footnotes('A[^my note] B[^X] C[^My  Note].\n\n[^my note]: Spaced.\n[^x]: Lower.\n')).toBe('A[^my-note] B[^x] C[^my-note].\n\n[^my-note]: Spaced.\n\n[^x]: Lower.\n');
	});

	it('keeps a label from taking the name of another', () => {
		expect(footnotes('A[^a b] B[^a-b].\n\n[^a b]: One.\n\n[^a-b]: Two.\n')).toBe('A[^a-b] B[^a-b-2].\n\n[^a-b]: One.\n\n[^a-b-2]: Two.\n');
	});

	it('keeps the first definition of a label, and gives the second a name no reference has', () => {
		expect(footnotes('C[^d].\n\n[^d]: First.\n[^D]: Second.\n')).toBe('C[^d].\n\n[^d]: First.\n\n[^d-duplicate]: Second.\n');
	});

	it('leaves a reference to no definition, a colon after a reference, and code alone', () => {
		expect(footnotes('A[^gone] and[^1]: said.\n\n[^1]: One.\n')).toBe('A[^gone] and[^1]: said.\n\n[^1]: One.\n');
		const code = 'Text `[^a b]`\n```\n[^a b]: x\n```\n\n[^a b]: Def.\n';
		expect(footnotes(code)).toBe('Text `[^a b]`\n```\n[^a b]: x\n```\n\n[^a-b]: Def.\n');
		expect(footnotes('No notes here.\n')).toBe('No notes here.\n');
	});
});

describe('liftHeadings', () => {
	it('takes the leading H1 as the title and promotes the rest', () => {
		expect(liftHeadings('# Title\n\n## Section\n\n### Sub\ntext')).toEqual({ title: 'Title', body: '\n# Section\n\n## Sub\ntext' });
	});

	it('finds the H1 after blank lines left by the frontmatter or a comment', () => {
		expect(liftHeadings('\n\n# Title\nbody').title).toBe('Title');
	});

	it('drops closing hashes from the title', () => {
		expect(liftHeadings('# Title ##\n').title).toBe('Title');
	});

	it('does not promote when an H1 is left in the body', () => {
		expect(liftHeadings('# Meeting\n\n## Notes\n\n# Tasks\n')).toEqual({ title: 'Meeting', body: '\n## Notes\n\n# Tasks\n' });
	});

	it('promotes without a title when the note has no H1 at all', () => {
		expect(liftHeadings('intro\n\n## A\n')).toEqual({ title: null, body: 'intro\n\n# A\n' });
	});

	it('only takes an H1 that opens the note', () => {
		expect(liftHeadings('intro\n# Late\n## A').title).toBeNull();
	});

	it('leaves tags and code alone', () => {
		expect(liftHeadings('#tag\n```\n## not a heading\n```\n## A').body).toBe('#tag\n```\n## not a heading\n```\n# A');
	});
});
