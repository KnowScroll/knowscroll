/** The most mentions one message stores; later ones stay plain text. */
export const MAX_STORED_MENTIONS = 10;

/** One `@token` found in a text: the token without the `@`, and where the `@` and the token sit (UTF-16 code units). */
export interface ParsedMention {
  readonly token: string;
  readonly start: number;
  /** Length of the `@` and the token together. */
  readonly length: number;
}

/** The people and residents of one room (or any scope) that a mention may name. */
export interface MentionRoster {
  readonly people: readonly { readonly accountId: string; readonly handle: string }[];
  readonly residents: readonly { readonly residentId: string; readonly name: string }[];
}

export type ResolvedMention =
  | { readonly kind: 'person'; readonly accountId: string; readonly start: number; readonly length: number }
  | { readonly kind: 'resident'; readonly residentId: string; readonly start: number; readonly length: number };

/**
 * A mention starts at an `@` that begins a word, so an address such as `a@nova.example` names no one. The token is
 * letters, digits and underscores, and may contain a `.` or `_` between them, so `@asha.rao.` ends before the last dot.
 */
const MENTION_PATTERN = /(?<![\p{L}\p{N}_.])@([\p{L}\p{N}_]+(?:\.[\p{L}\p{N}_]+)*)/gu;

/** Group chat words that address no one in particular: plain text, never a mention. */
const BROADCAST_WORDS: ReadonlySet<string> = new Set(['everyone', 'here']);

/** Every `@token` at a word start, in text order, except `@everyone` and `@here`. */
export function parseMentions(text: string): readonly ParsedMention[] {
  if (!text.includes('@')) return [];
  const found: ParsedMention[] = [];
  for (const match of text.matchAll(MENTION_PATTERN)) {
    const token = match[1]!;
    if (BROADCAST_WORDS.has(token.toLowerCase())) continue;
    found.push({ token, start: match.index, length: token.length + 1 });
  }
  return found;
}

/**
 * The mentions that name someone in the roster, whole and in any case. A handle that matches a person wins over
 * a resident's name. Anything else stays plain text. Only the first {@link MAX_STORED_MENTIONS} are kept.
 */
export function resolveMentions(parsed: readonly ParsedMention[], roster: MentionRoster): readonly ResolvedMention[] {
  const people = new Map(roster.people.map((person) => [person.handle.toLowerCase(), person.accountId]));
  const residents = new Map(roster.residents.map((resident) => [resident.name.toLowerCase(), resident.residentId]));
  const resolved: ResolvedMention[] = [];
  for (const mention of parsed) {
    const key = mention.token.toLowerCase();
    const accountId = people.get(key);
    const residentId = residents.get(key);
    const place = { start: mention.start, length: mention.length };
    if (accountId !== undefined) resolved.push({ kind: 'person', accountId, ...place });
    else if (residentId !== undefined) resolved.push({ kind: 'resident', residentId, ...place });
    if (resolved.length === MAX_STORED_MENTIONS) break;
  }
  return resolved;
}
