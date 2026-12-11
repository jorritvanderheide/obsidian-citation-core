#!/usr/bin/env node
// Which plugin imports each name src/index.ts exports, to keep the core to
// what's shared (CLAUDE.md, "Only what is shared"):
//
//   node scripts/uses.mjs
//
// The plugins are read from the folders next to this one,
// ../obsidian-<name>/src. A name only one plugin imports is a candidate to move
// into that plugin, and a name none imports, to go. writing.ts is the
// exception: only Due Credit writes citations, but it writes the forms the
// filter reads, so it stays next to the filter. It's a list to read, not a
// test: it always exits 0.
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const core = join(dirname(fileURLToPath(import.meta.url)), '..');
const plugins = ['due-credit', 'in-the-open', 'take-the-floor'];

// Every exported name, by the module it's exported from, and which are types:
// those are part of a function's signature, so they aren't flagged.
const exported = new Map();
const types = new Set();
for (const match of readFileSync(join(core, 'src', 'index.ts'), 'utf8').matchAll(/export\s*\{([^}]*)\}\s*from\s*'([^']+)'/g)) {
	for (const each of match[1].split(',').map((one) => one.trim()).filter(Boolean)) {
		const name = each.replace(/^type\s+/, '');
		exported.set(name, match[2]);
		if (each !== name) types.add(name);
	}
}

const walk = (folder) =>
	readdirSync(folder).flatMap((entry) => {
		const path = join(folder, entry);
		return statSync(path).isDirectory() ? walk(path) : path.endsWith('.ts') ? [path] : [];
	});

// Every name each plugin imports from the core.
const users = new Map([...exported.keys()].map((name) => [name, []]));
const lines = [];
for (const plugin of plugins) {
	const src = join(core, '..', `obsidian-${plugin}`, 'src');
	if (!existsSync(src)) {
		lines.push(`(${plugin} isn't next to the core, so it's left out)`);
		continue;
	}
	const imported = new Set();
	for (const file of walk(src)) {
		for (const match of readFileSync(file, 'utf8').matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*'obsidian-citation-core'/g)) {
			for (const name of match[1].split(',').map((each) => each.trim().replace(/^type\s+/, '')).filter(Boolean)) imported.add(name);
		}
	}
	for (const name of imported) users.get(name)?.push(plugin);
}

const width = Math.max(...[...users.keys()].map((name) => name.length));
for (const [name, by] of [...users].sort(([a], [b]) => a.localeCompare(b))) {
	const note = types.has(name) ? '' : by.length === 0 ? '  ← no plugin imports it' : by.length === 1 && !exported.get(name).endsWith('/writing') ? '  ← only one plugin' : '';
	lines.push(`${name.padEnd(width)}  ${by.join(', ') || '-'}${note}`);
}
// Written at once, so a reader that stops early, like head, gets no error.
process.stdout.on('error', () => {});
process.stdout.write(`${lines.join('\n')}\n`);
