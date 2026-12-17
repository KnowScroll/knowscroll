#!/usr/bin/env node
/**
 * Writes the list of all emoji the picker and the `:code` list use, from `emojibase-data` (MIT): each with its name, Slack's
 * codes for it (the `iamcal` set) and the words it is found by. Run by hand after a new version of that package:
 * `node scripts/emoji/build-list.mjs`.
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const core = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'packages/client-core');
const require = createRequire(join(core, 'package.json'));
const data = require('emojibase-data/en/data.json');
const codes = require('emojibase-data/en/shortcodes/iamcal.json');
/** Newer ones are an empty box on many phones and computers. */
const NEWEST = 15;
const GROUPS = [
  ['Smileys', 0],
  ['People', 1],
  ['Animals and nature', 3],
  ['Food and drink', 4],
  ['Activities', 6],
  ['Travel and places', 5],
  ['Objects', 7],
  ['Symbols', 8],
  ['Flags', 9],
];
const TONES = ['🏻', '🏼', '🏽', '🏾', '🏿'];

/** The emoji in a skin tone, as the app makes it: the tone right after the first sign. */
const toned = (emoji, tone) => {
  const [first, ...rest] = [...emoji];
  return [first, tone, ...(rest[0] === '️' ? rest.slice(1) : rest)].join('');
};
const line = (entry) => {
  const named = codes[entry.hexcode] ?? entry.label.replace(/[^a-z0-9]+/gu, '_');
  const shorts = Array.isArray(named) ? named : [named];
  const hasTones =
    entry.skins !== undefined &&
    TONES.every((tone, at) => entry.skins.some((skin) => skin.tone === at + 1 && skin.emoji === toned(entry.emoji, tone)));
  const words = [...new Set([...entry.label.split(/[^a-z0-9+]+/iu), ...(entry.tags ?? [])])].filter((word) => word !== '');
  return [entry.emoji, entry.label, shorts.join(' '), words.join(' '), hasTones ? 'tones' : ''].join('\t');
};

const groups = GROUPS.map(([name, group]) => ({
  name,
  lines: data
    .filter((entry) => entry.group === group && entry.version <= NEWEST)
    .sort((a, b) => a.order - b.order)
    .map(line),
}));
const text = `// Made by scripts/emoji/build-list.mjs from emojibase-data (MIT). Not written by hand.
/** Each line: the emoji, its name, Slack's codes, the words it is found by, and "tones" if it has skin tones. */
export const EMOJI_LINES: readonly { readonly name: string; readonly lines: string }[] = ${JSON.stringify(
  groups.map(({ name, lines }) => ({ name, lines: lines.join('\n') })),
  null,
  2,
)};
`;
writeFileSync(join(core, 'src/emoji/emoji-lines.generated.ts'), text);
console.log(groups.map(({ name, lines }) => `${name} ${String(lines.length)}`).join(', '), `${(text.length / 1024).toFixed(0)} KB`);
