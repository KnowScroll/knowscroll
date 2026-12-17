import { EMOJI_LINES } from './emoji-lines.generated';
import { PARTY_EMOJI } from './party-emoji';

/** One emoji of the picker. */
export interface ListedEmoji {
  /** What goes into a text: the emoji itself, or a party emoji's code between colons. */
  readonly text: string;
  readonly name: string;
  /** The code it is shown with, Slack's where it has one. */
  readonly code: string;
  readonly codes: readonly string[];
  readonly tones: boolean;
  readonly party: boolean;
  /** Small letters, one blank between: what it is found by. */
  readonly words: readonly string[];
}

/** A skin tone: 0 is the yellow one, 1 the lightest, 5 the darkest. */
export type SkinTone = 0 | 1 | 2 | 3 | 4 | 5;

const TONES = ['', '🏻', '🏼', '🏽', '🏾', '🏿'] as const;

function listed(line: string): ListedEmoji {
  const [text = '', name = '', codes = '', words = '', tones = ''] = line.split('\t');
  const all = codes.split(' ');
  return {
    text,
    name,
    code: all[0] ?? '',
    codes: all,
    tones: tones !== '',
    party: false,
    words: words.toLowerCase().split(' '),
  };
}

/** All emoji by group, the party ones first. This module is big: the app loads it when somebody first needs it. */
export const emojiGroups: readonly { readonly name: string; readonly emoji: readonly ListedEmoji[] }[] = [
  {
    name: 'Party',
    emoji: PARTY_EMOJI.map(({ code, name }) => ({
      text: `:${code}:`,
      name,
      code,
      codes: [code],
      tones: false,
      party: true,
      words: name.split(' '),
    })),
  },
  ...EMOJI_LINES.map(({ name, lines }) => ({ name, emoji: lines.split('\n').map(listed) })),
];

const all = emojiGroups.flatMap(({ emoji }) => emoji);
const byCode = new Map(all.flatMap((emoji) => emoji.codes.map((code) => [code, emoji] as const)));

/** An emoji in the person's skin tone, if it has tones. */
export function inTone({ text, tones }: Pick<ListedEmoji, 'text' | 'tones'>, tone: SkinTone): string {
  if (!tones || tone === 0) return text;
  const [first = '', ...rest] = [...text];
  return [first, TONES[tone], ...(rest[0] === '️' ? rest.slice(1) : rest)].join('');
}

/** How well an emoji fits: 0 is its whole code, higher is further away, undefined is not at all. */
function distance({ codes, words, name }: ListedEmoji, typed: string): number | undefined {
  if (codes.includes(typed)) return 0;
  if (codes.some((code) => code.startsWith(typed))) return 1;
  if (codes.some((code) => code.split(/[-_]/u).some((part) => part.startsWith(typed)))) return 2;
  if (words.some((word) => word.startsWith(typed)) || name.toLowerCase().includes(typed)) return 3;
  const parts = typed.split(' ');
  return parts.length > 1 && parts.every((part) => words.some((word) => word.startsWith(part))) ? 4 : undefined;
}

/** The emoji that fit what somebody typed, the closest first and otherwise in the picker's order. */
export function findEmoji(typed: string, most: number): readonly ListedEmoji[] {
  const query = typed.trim().toLowerCase().replace(/\s+/gu, ' ');
  if (query === '') return [];
  return all
    .flatMap((emoji, order) => {
      const far = distance(emoji, query);
      return far === undefined ? [] : [{ emoji, far, order }];
    })
    .sort((a, b) => a.far - b.far || a.order - b.order)
    .slice(0, most)
    .map(({ emoji }) => emoji);
}

/** What a whole code puts into the text, without its colons: 🎉 for `tada`. */
export const textOfCode = (code: string): string | undefined => byCode.get(code)?.text;

/** Thirty-two that people use most and that move: they stand together, before the groups. */
const MOVING = '🎉 ❤️ 🔥 🤯 😂 👍 🚀 😍 🥳 😭 👏 💯 👀 🙏 🌟 💡 ✨ 😎 😱 😴 🤗 🤔 🌈 🐙 🦄 🍕 🎈 🏆 🌋 🛸 👋 🥺'.split(
  ' ',
);

const byText = new Map(all.map((emoji) => [emoji.text, emoji]));

/** The emoji of these texts, without those this version does not know. */
export const listedOf = (texts: readonly string[]): readonly ListedEmoji[] =>
  texts.flatMap((text) => byText.get(text) ?? []);

export const movingPicks: readonly ListedEmoji[] = listedOf(MOVING);
