/** Which part of the picker an option stands in: who has the room open, the other members, or the residents. */
export type MentionSection = 'here' | 'room' | 'residents';

/** The drawn face of an option: a letter on a colour. Decoration only; the name is always written beside it. */
export interface MentionFace {
  readonly colour: string;
  readonly foreground: string;
  readonly initial: string;
}

/** One actual, currently visible recipient. Picking one edits a draft; it never sends. */
export interface MentionOption {
  readonly id: string;
  readonly kind: 'person' | 'resident';
  /** The name shown: a person's display name, a resident's name. */
  readonly name: string;
  /** What goes after the `@` in the draft: a person's sharing handle, a resident's name. */
  readonly insert: string;
  readonly label: string;
  readonly section: MentionSection;
  readonly face: MentionFace;
  readonly status?: string;
  readonly disabled?: boolean;
}

export interface MentionQuery {
  readonly start: number;
  readonly end: number;
  readonly query: string;
}

/** The @token at the caret, excluding email addresses. Replacing it preserves text on both sides. */
export function mentionQuery(text: string, caret: number): MentionQuery | undefined {
  const prefix = text.slice(0, caret);
  const found = /(?:^|\s)@([^\s@]*)$/u.exec(prefix);
  if (found === null) return undefined;
  let end = caret;
  while (end < text.length && /[^\s@]/u.test(text[end]!)) end++;
  return { start: caret - found[1]!.length - 1, end, query: found[1]! };
}

/**
 * The resident a draft names first, at the same whole-name boundary as the room's authoritative parser: that is the
 * resident that receives the turn. A person's handle is never a resident, so only resident options are looked at.
 */
export function mentionedOption(text: string, options: readonly MentionOption[]): MentionOption | undefined {
  // A handle that matches a member wins over a resident's name, as it does on the server.
  const handles = new Set(
    options.filter((option) => option.kind === 'person').map((option) => option.insert.toLowerCase()),
  );
  const residents = options.filter((option) => option.kind === 'resident' && !handles.has(option.insert.toLowerCase()));
  const escape = (name: string) => name.replaceAll(/[\\^$.*+?()[\]{}|]/gu, '\\$&');
  const names = residents.map((option) => escape(option.insert)).join('|');
  if (names === '') return undefined;
  const match = new RegExp(`(?<![\\p{L}\\p{N}_.])@(${names})(?![\\p{L}\\p{N}_])`, 'iu').exec(text);
  return match === null
    ? undefined
    : residents.find((option) => option.insert.toLowerCase() === match[1]!.toLowerCase());
}

/** Whether a typed prefix names this option: by display name or by what would be inserted. */
export function optionMatches(option: MentionOption, query: string): boolean {
  const wanted = query.toLowerCase();
  return option.name.toLowerCase().startsWith(wanted) || option.insert.toLowerCase().startsWith(wanted);
}

export function insertMention(text: string, query: MentionQuery, name: string): { text: string; caret: number } {
  const mention = `@${name} `;
  return {
    text: text.slice(0, query.start) + mention + text.slice(query.end).replace(/^ /u, ''),
    caret: query.start + mention.length,
  };
}
