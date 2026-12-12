import type { MatchInvite, MatchmakerOptIn } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { TALK_QUERY_KEY } from './account-scope-socket';
import { apiProblem } from './api-client';
import { talkFailure } from './talk-failure';

const VERSION = 'matchmaker.v1' as const;

/** The person's own opt-in under Talk's key, so a Clear or a sign-out drops it with the rest of the scope. */
export const matchmakerKey = (scope: AccountScope): readonly (string | number)[] =>
  scope.queryKey(TALK_QUERY_KEY, 'matchmaker', 'opt-in');

/** The invitations that wait for the person, under Talk's key, so a focus and a reconnect read them again with the rest of Talk. */
export const matchInvitesKey = (scope: AccountScope): readonly (string | number)[] =>
  scope.queryKey(TALK_QUERY_KEY, 'matchmaker', 'invites');

/** Whether the person wants to be matched, whether they are told, and whether they can turn matching on. A failed request throws; `talkFailure` classifies it. */
export async function readMatchmakerOptIn(scope: AccountScope): Promise<MatchmakerOptIn> {
  return scope.api.matchmaker.readOptIn({ version: VERSION });
}

export type MatchmakerChange = { readonly enabled?: boolean; readonly notifyOnMatch?: boolean };

export type SetMatchmakerOptIn =
  | { readonly kind: 'done'; readonly optIn: MatchmakerOptIn }
  /** Matching needs a claimed sharing profile and the person has none: the one refusal they can act on. */
  | { readonly kind: 'needs_profile' }
  | { readonly kind: 'unavailable' | 'offline' | 'failed' | 'ended' };

/**
 * Changes one or both switches. Each is the state wanted, so asking for the state a switch already has changes nothing, and a retry
 * after an unknown outcome is safe. What the server says is kept as the opt-in, so the sheet, Talk and Settings agree at once.
 */
export async function setMatchmakerOptIn(scope: AccountScope, change: MatchmakerChange): Promise<SetMatchmakerOptIn> {
  try {
    const optIn = await scope.api.matchmaker.setOptIn({ version: VERSION, ...change });
    scope.queryClient.setQueryData(matchmakerKey(scope), optIn);
    // Whatever the switch said, the invitations that wait are read again: matching on may reveal one that was waiting.
    void scope.queryClient.invalidateQueries({ queryKey: matchInvitesKey(scope) });
    return { kind: 'done', optIn };
  } catch (error) {
    if (apiProblem(error)?.code === 'UNPROCESSABLE_REQUEST') return { kind: 'needs_profile' };
    const failure = talkFailure(error);
    return { kind: failure === 'stale' ? 'failed' : failure };
  }
}

/** The invitations to engine rooms that wait for an answer, newest first. A failed request throws; `talkFailure` classifies it. */
export async function readMatchInvites(scope: AccountScope): Promise<readonly MatchInvite[]> {
  const answer = await scope.api.matchmaker.readInvites({ version: VERSION });
  return answer.invites;
}

export type AnswerMatchInvite =
  /**
   * `joined`: the person is in the room now (and `roomId` says which). When not, `notJoined` says why in a word: the room waits for
   * a second yes, it is full, or it is closed to the person. The answer is kept in each case.
   */
  | {
      readonly kind: 'done';
      readonly joined: boolean;
      readonly roomId?: string;
      readonly notJoined?: 'waiting' | 'full' | 'closed_to_you';
    }
  /** A "not now" became a yes, and the rooms the person is in with their other invitations fill the places they may hold. The one refusal they can act on. */
  | { readonly kind: 'limit_reached' }
  | { readonly kind: 'unavailable' | 'offline' | 'failed' | 'ended' };

/**
 * Answers one invitation: yes asks to join, no puts the card away. The same answer again changes nothing, so the person may tap again
 * after an unknown outcome. A lapsed invitation is `unavailable`.
 */
export async function answerMatchInvite(
  scope: AccountScope,
  inviteId: string,
  answer: 'yes' | 'no',
): Promise<AnswerMatchInvite> {
  try {
    const result = await scope.api.matchmaker.answerInvite({ version: VERSION, inviteId, answer });
    return {
      kind: 'done',
      joined: result.joined,
      ...(result.roomId === undefined ? {} : { roomId: result.roomId }),
      ...(result.notJoined === undefined ? {} : { notJoined: result.notJoined }),
    };
  } catch (error) {
    // Only a "not now" changed to a yes can be refused as unprocessable: the person is at the limit of the rooms they may hold.
    if (apiProblem(error)?.code === 'UNPROCESSABLE_REQUEST') return { kind: 'limit_reached' };
    const failure = talkFailure(error);
    return { kind: failure === 'stale' ? 'failed' : failure };
  }
}

const plural = (count: number, one: string, many: string): string => `${String(count)} ${count === 1 ? one : many}`;

/** The card's first line: "Matched · 5 readers · 2 said yes". It names a count of readers and never a reason. */
export function inviteHeadline(room: MatchInvite['room']): string {
  const readers = `Matched · ${plural(room.readers, 'reader', 'readers')}`;
  return room.yes === 0 ? readers : `${readers} · ${String(room.yes)} said yes`;
}

/** "Lena", "Lena and Omar", "Lena, Omar and Kenji": the names as people read a list. */
const listOf = (names: readonly string[]): string =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;

/**
 * Who is already in, and how many are still to answer: "Lena and Omar are in. 2 more invited." The reader is one of the readers
 * and is not "more" until they have said yes (then they are in the list). A room nobody has said yes to says so, and a room
 * everyone has answered adds no count.
 */
export function inviteWhoIsIn(invite: MatchInvite): string {
  const { room } = invite;
  const more = room.readers - room.yes - (invite.answer === 'yes' ? 0 : 1);
  const left = more > 0 ? ` ${String(more)} more invited.` : '';
  if (room.yes === 0) return `Nobody has said yes yet.${left}`;
  const names = listOf(room.yesPeople.map((person) => person.displayName));
  return `${names} ${room.yes === 1 ? 'is' : 'are'} in.${left}`;
}

/** An open room with no place left: the card says so in place of the Join button. */
export const INVITE_FULL_LINE = 'This room is full now.';
/** An open room with someone in it who is in a block with the person, either way. It says no more: not who, and not which way. */
export const INVITE_CLOSED_LINE = 'This room is no longer open to you.';
/** A "not now" changed to a yes with no place to take. No number: the limit is a setting. */
export const INVITE_LIMIT_LINE = 'You are in as many matched rooms as you can be. Leave one to join this one.';

/** The line that stands in place of the Join button, or none when a yes can join (or wait for a second reader). */
export function inviteLine(room: MatchInvite['room']): string | undefined {
  if (room.closedToYou) return INVITE_CLOSED_LINE;
  return room.open && room.full ? INVITE_FULL_LINE : undefined;
}

/** The first line of an engine room's # general (V6_P03): how many readers it was made for. None when the room does not say. */
export function roomOpenedLine(madeFor: number | undefined): string | undefined {
  return madeFor === undefined ? undefined : `Room opened · made for ${plural(madeFor, 'reader', 'readers')}`;
}

/** The one line a resting engine room carries: its members can read it, and a message wakes it. */
export const ROOM_RESTING_LINE = 'This room is resting. Write to wake it.';
