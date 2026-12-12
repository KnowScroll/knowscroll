import {
  MAX_STORED_MENTIONS,
  namesToResolve,
  parseMentions,
  resolveMentions,
  type ResolvedMention,
} from '../../messages/public.js';
import type { CastMember } from '../domain/cast.js';
import type { InhabitantId } from '../domain/contribution.js';

/** Only this many `@words` of a text are looked at, so a text made of them cannot cost a long lookup. */
const MENTION_WORDS_CHECKED = MAX_STORED_MENTIONS * 5;

/** The two reads that decide who a room may name: who has this handle, and which of those are in the room now. */
export interface MentionLookups {
  /** The people with a claimed profile whose handle is one of these names (lower case). */
  handles(names: readonly string[]): Promise<readonly { readonly accountId: string; readonly handle: string }[]>;
  /** Which of these accounts are current members: not left, not removed. */
  currentMembers(accountIds: readonly string[]): Promise<ReadonlySet<string>>;
}

/**
 * The mentions a message in this room stores: a current member named by handle, and a resident of the room's cast named by
 * name, both whole and in any case, in text order (the shared rule, `messages/domain/mentions.ts`). A person who left or was
 * removed, a person who never joined and anything else stay plain text. A person who blocked the author is still stored: a
 * chip must look the same to everyone, so the author never learns of the block (D-051).
 */
export async function storedMentionsOf(
  text: string,
  cast: readonly CastMember[],
  lookups: MentionLookups,
): Promise<readonly ResolvedMention[]> {
  const parsed = parseMentions(text).slice(0, MENTION_WORDS_CHECKED);
  if (parsed.length === 0) return [];
  const found = await lookups.handles(namesToResolve(parsed));
  const current = found.length === 0 ? new Set<string>() : await lookups.currentMembers(found.map((p) => p.accountId));
  return resolveMentions(parsed, {
    people: found.filter((person) => current.has(person.accountId)),
    residents: cast.map((member) => ({ residentId: member.inhabitant, name: member.name })),
  });
}

/** The resident a message asks: the first one its stored mentions name, so a message asks once (D-167). */
export function askedResident(
  mentions: readonly ResolvedMention[],
  cast: readonly CastMember[],
): InhabitantId | undefined {
  for (const mention of mentions) {
    if (mention.kind !== 'resident') continue;
    const member = cast.find((candidate) => candidate.inhabitant === mention.residentId);
    if (member !== undefined) return member.inhabitant;
  }
  return undefined;
}
