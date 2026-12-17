import {
  MAX_THREAD_FRIENDS,
  type PublicPersonRef,
  type ThreadInvite,
  type ThreadMessage,
  type ThreadParticipant,
} from '@knowscroll/contracts';
import { isMissing, type Hole } from './message-gap';

/** A piece of a line in the conversation. A name stands out from the words around it. */
export interface LinePiece {
  readonly words: string;
  readonly name: boolean;
}

const plain = (words: string): LinePiece => ({ words, name: false });
const named = (person: PublicPersonRef): LinePiece => ({ words: person.displayName, name: true });

/**
 * "Ravi Menon invited Kenji Mori. They can read everything already said here." Everybody in the thread sees it, because what
 * they wrote before can now be read by one person more (D-510).
 */
export function inviteWords(invite: ThreadInvite, ownPersonId: string | undefined): readonly LinePiece[] {
  const you = invite.person.personId === ownPersonId;
  const reads = `${you ? 'You' : 'They'} can read everything already said here.`;
  if (invite.by === undefined)
    return you ? [plain(`You were invited. ${reads}`)] : [named(invite.person), plain(` was invited. ${reads}`)];
  const by = invite.by.personId === ownPersonId ? plain('You') : named(invite.by);
  return [by, plain(' invited '), you ? plain('you') : named(invite.person), plain(`. ${reads}`)];
}

/**
 * The lines by the message they stand under, 0 for those before every message. A line that belongs among earlier messages
 * which are not read yet is left out until they are, also when they are missing in between (`gap`).
 */
export function invitesAfter(
  invites: readonly ThreadInvite[],
  messages: readonly ThreadMessage[],
  hasOlder: boolean,
  gap?: Hole,
): ReadonlyMap<number, readonly ThreadInvite[]> {
  const places = new Map<number, ThreadInvite[]>();
  const first = messages[0]?.sequence ?? 0;
  for (const invite of invites) {
    if ((hasOlder && invite.afterSequence < first - 1) || isMissing(invite.afterSequence, gap)) continue;
    const under = messages.findLast(({ sequence }) => sequence <= invite.afterSequence)?.sequence ?? 0;
    places.set(under, [...(places.get(under) ?? []), invite]);
  }
  return places;
}

/** What stands under the name of somebody who has not answered yet. Nothing for the others. */
export function waitingWords(
  { person, joined }: ThreadParticipant,
  invites: readonly ThreadInvite[],
  ownPersonId: string | undefined,
): string | undefined {
  if (joined) return undefined;
  const by = invites.find((invite) => invite.person.personId === person.personId)?.by;
  if (by === undefined) return 'Waiting for an answer';
  return `${by.personId === ownPersonId ? 'You' : by.displayName} invited them · waiting for an answer`;
}

/** Why a friend can't be picked for this thread, in the list of friends to invite. */
export function inviteNote(participants: readonly ThreadParticipant[], personId: string): string | undefined {
  const there = participants.find(({ person }) => person.personId === personId);
  return there === undefined ? undefined : there.joined ? 'In the thread' : 'Invited';
}

/** Whether every place is taken, also by those who have not answered. */
export const threadIsFull = (participants: readonly ThreadParticipant[]): boolean =>
  participants.length > MAX_THREAD_FRIENDS;
