// The settings the citation plugins share, and where a sibling's differ.
//
// Due Credit, In the Open and Take the Floor each ask for the same pandoc,
// bibliography, papers folder, citation key property and citation style, and
// Paper Trail for a papers folder. Each works on its own, so each keeps its
// own copy. A settings tab reads the others' `data.json` to say when they
// disagree, and to copy theirs when you ask: the same note should cite the
// same way in a Word file, a post and a talk.

/** The settings the citation plugins share, by their name in `data.json`. */
export const SHARED = ['bibliography', 'csl', 'literatureFolder', 'keyProperty', 'pandocPath'] as const;

export type SharedKey = (typeof SHARED)[number];

/** Some of the shared settings, as one plugin has them. */
export type Shared = Partial<Record<SharedKey, string>>;

/** The plugins that share them, by id and by the name a person knows. */
export const SIBLINGS: readonly { id: string; name: string }[] = [
	{ id: 'due-credit', name: 'Due Credit' },
	{ id: 'in-the-open', name: 'In the Open' },
	{ id: 'take-the-floor', name: 'Take the Floor' },
	{ id: 'paper-trail', name: 'Paper Trail' },
];

/** How each setting is called in a sentence. */
const WORDS: Record<SharedKey, string> = {
	bibliography: 'bibliography',
	csl: 'citation style',
	literatureFolder: 'papers folder',
	keyProperty: 'citation key property',
	pandocPath: 'pandoc',
};

/**
 * The shared settings in a sibling's `data.json`, those it has as text.
 * Paper Trail shares only its papers folder, which it calls `papersFolder`.
 */
export function sharedIn(id: string, data: unknown): Shared {
	if (data === null || typeof data !== 'object') return {};
	const record = data as Record<string, unknown>;
	if (id === 'paper-trail') return typeof record.papersFolder === 'string' ? { literatureFolder: record.papersFolder } : {};
	const shared: Shared = {};
	for (const key of SHARED) {
		const value = record[key];
		if (typeof value === 'string') shared[key] = value;
	}
	return shared;
}

/** A value as it means something: a bibliography's paths one per line, a folder without a slash at its end. */
function meaning(key: SharedKey, value: string): string {
	if (key === 'bibliography')
		return value
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter(Boolean)
			.join('\n');
	if (key === 'literatureFolder') return value.trim().replace(/\/+$/, '');
	return value.trim();
}

/** The shared settings a sibling has and says otherwise than `own`. */
export function differing(own: Shared, theirs: Shared): SharedKey[] {
	return SHARED.filter((key) => theirs[key] !== undefined && own[key] !== undefined && meaning(key, theirs[key]) !== meaning(key, own[key]));
}

/**
 * What to say under a setting when siblings have another value for it, or
 * null when none does: "In the Open uses apa." Siblings that agree with each
 * other are named together.
 */
export function siblingStatus(key: SharedKey, own: Shared, siblings: readonly { name: string; shared: Shared }[]): string | null {
	const byValue = new Map<string, string[]>();
	for (const { name, shared } of siblings) {
		if (!differing(own, shared).includes(key)) continue;
		const value = meaning(key, shared[key] ?? '');
		byValue.set(value, [...(byValue.get(value) ?? []), name]);
	}
	if (byValue.size === 0) return null;
	return [...byValue]
		.map(([value, names]) => {
			const who = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
			const plural = names.length > 1;
			return value === '' ? `${who} ${plural ? 'leave' : 'leaves'} it empty.` : `${who} ${plural ? 'use' : 'uses'} ${value.split('\n').join(', ')}.`;
		})
		.join(' ');
}

/** What a button that copies a sibling's settings says it does: "Use Due Credit's bibliography and citation style." */
export function copyLabel(name: string, keys: readonly SharedKey[]): string {
	const words = keys.map((key) => WORDS[key]);
	const list = words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
	return `Use ${name}'s ${list}.`;
}
