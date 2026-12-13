import {
  MAX_STORED_MENTIONS,
  namesToResolve,
  parseMentions,
  resolveMentions,
  type ResolvedMention,
} from '../../messages/public.js';
import { mentionRecipients, type NewNotice } from '../../notices/public.js';
import type { CastMember } from '../domain/residents/cast.js';
import type { ResidentId } from '../domain/residents/roles.js';
import type { NotifySetting } from '../domain/membership.js';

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
    residents: cast.map((member) => ({ residentId: member.residentId, name: member.name })),
  });
}

/** The resident a message asks: the first one its stored mentions name, so a message asks once (D-167). */
export function askedResident(
  mentions: readonly ResolvedMention[],
  cast: readonly CastMember[],
): ResidentId | undefined {
  for (const mention of mentions) {
    if (mention.kind !== 'resident') continue;
    const member = cast.find((candidate) => candidate.residentId === mention.residentId);
    if (member !== undefined) return member.residentId;
  }
  return undefined;
}

/** The three things a send does to tell the people it names: read their settings, read who blocked the author, and leave the notices. */
export interface MentionNoticeReads {
  /** The notification setting of each of these accounts that is a current member. */
  notifyAmong(accountIds: readonly string[]): Promise<ReadonlyMap<string, NotifySetting>>;
  /** Which of these accounts blocked the author. Server-only: used to leave a notice out and for nothing else. */
  blockers(accountIds: readonly string[]): Promise<ReadonlySet<string>>;
  record(notices: readonly NewNotice[], now: Date): Promise<void>;
}

/**
 * Leaves a notice for each person a just-stored message names who should hear of it: a current member, not the author, with the room
 * not turned Off, and who has not blocked the author (so the author can never tell). The blocks are asked only about the people
 * who would otherwise be told. Runs in the send's transaction after the mentions are stored, so a message that fails leaves no
 * notice. A resident named in the text is asked, not told: it is no person to leave a notice for.
 */
export async function recordMentionNotices(
  reads: MentionNoticeReads,
  input: {
    readonly mentions: readonly ResolvedMention[];
    readonly authorAccountId: string;
    readonly roomId: string;
    readonly discussionId: string;
    readonly messageSequence: number;
    readonly now: Date;
  },
): Promise<void> {
  const named = [
    ...new Set(input.mentions.flatMap((mention) => (mention.kind === 'person' ? [mention.accountId] : []))),
  ];
  if (named.length === 0) return;
  const settings = await reads.notifyAmong(named);
  const candidates = named.filter((accountId) => {
    const setting = settings.get(accountId);
    return setting !== undefined && setting !== 'off' && accountId !== input.authorAccountId;
  });
  if (candidates.length === 0) return;
  const blockedAuthor = await reads.blockers(candidates);
  const notices: NewNotice[] = mentionRecipients({
    authorAccountId: input.authorAccountId,
    mentioned: named,
    settings,
    blockedAuthor,
  }).map((accountId) => ({
    accountId,
    kind: 'mention',
    roomId: input.roomId,
    discussionId: input.discussionId,
    messageSequence: input.messageSequence,
    actor: { kind: 'person', accountId: input.authorAccountId },
  }));
  if (notices.length > 0) await reads.record(notices, input.now);
}

/**
 * Leaves a notice for the person a resident's line named, in the transaction that stores the line (v6 5.4). The notice's actor is the
 * resident, so the person is told who asked them in by the name the resident has in this room. Nobody is blocked here: a resident is
 * no person, and it never learns of a block. A person who turned the room's notifications off is told nothing, as for a person's
 * mention; the mention itself is stored whatever they chose.
 */
export async function recordResidentMentionNotice(
  reads: Pick<MentionNoticeReads, 'notifyAmong' | 'record'>,
  input: {
    readonly accountId: string;
    readonly residentId: ResidentId;
    readonly roomId: string;
    readonly discussionId: string;
    readonly messageSequence: number;
    readonly now: Date;
  },
): Promise<void> {
  const setting = (await reads.notifyAmong([input.accountId])).get(input.accountId);
  if (setting === undefined || setting === 'off') return;
  await reads.record(
    [
      {
        accountId: input.accountId,
        kind: 'mention',
        roomId: input.roomId,
        discussionId: input.discussionId,
        messageSequence: input.messageSequence,
        actor: { kind: 'resident', residentId: input.residentId },
      },
    ],
    input.now,
  );
}
