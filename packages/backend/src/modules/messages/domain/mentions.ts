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

/** The text with every `@word` at a word start (including `@everyone` and `@here`) replaced by a space. */
export function withoutMentions(text: string): string {
  return text.includes('@') ? text.replaceAll(MENTION_PATTERN, ' ') : text;
}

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

/** Without its last `.part`: `asha.rao.thanks` becomes `asha.rao`. None once there is no dot left. */
const shorter = (name: string): string | undefined => {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? undefined : name.slice(0, dot);
};

/**
 * Every name the resolver may try for these tokens, lower-cased, longest first and each once: the token, then the token
 * without its last `.part`, and so on. A caller that looks names up in a store asks for exactly these.
 */
export function namesToResolve(parsed: readonly ParsedMention[]): readonly string[] {
  const names = new Set<string>();
  for (const mention of parsed)
    for (let name: string | undefined = mention.token.toLowerCase(); name !== undefined; name = shorter(name))
      names.add(name);
  return [...names];
}

/**
 * The mentions that name someone in the roster, whole and in any case. A handle that matches a person wins over
 * a resident's name. A handle may contain dots, so `@Vega.thanks` reads as one token: when a token names no one it is
 * tried again without its last `.part`, repeatedly, and the mention then covers only the part that matched
 * (`@Vega`). Anything that still names no one stays plain text. Only the first {@link MAX_STORED_MENTIONS} are kept.
 */
export function resolveMentions(parsed: readonly ParsedMention[], roster: MentionRoster): readonly ResolvedMention[] {
  const people = new Map(roster.people.map((person) => [person.handle.toLowerCase(), person.accountId]));
  const residents = new Map(roster.residents.map((resident) => [resident.name.toLowerCase(), resident.residentId]));
  const resolved: ResolvedMention[] = [];
  for (const mention of parsed) {
    // The length comes from the text as written: lower-casing can change a letter's length in code units.
    for (let written: string | undefined = mention.token; written !== undefined; written = shorter(written)) {
      const name = written.toLowerCase();
      const accountId = people.get(name);
      const residentId = residents.get(name);
      const place = { start: mention.start, length: written.length + 1 };
      if (accountId !== undefined) resolved.push({ kind: 'person', accountId, ...place });
      else if (residentId !== undefined) resolved.push({ kind: 'resident', residentId, ...place });
      else continue;
      break;
    }
    if (resolved.length === MAX_STORED_MENTIONS) break;
  }
  return resolved;
}
