import type { PersonalScopeTx } from '../../identity/public.js';
import type { EngineRooms } from '../../rooms/public.js';
import type { ReadBlockedAmong, ReadBlockersAmong } from '../../social/public.js';
import { admission } from '../domain/admission.js';
import { opensNow } from '../domain/lifecycle.js';
import type { InviteRow, InviteStore } from './ports.js';

/** What letting the people who said yes into a room needs, inside one person's own scope. */
export interface AdmitPorts {
  readonly readBlocked: ReadBlockedAmong;
  readonly readBlockers: ReadBlockersAmong;
  readonly rooms: EngineRooms;
  readonly invites: InviteStore;
  readonly openAt: () => number;
}

/**
 * - `gone`: the room is not forming or open any more.
 * - `waiting`: too few of the people who said yes can be let in to open a forming room, so it stays as it is and every yes is kept.
 * - `closed_to_you`: nobody could be let in, and the person in scope is in a block with someone already in the room, or with a
 *   yes-sayer let in before them.
 * - `done`: these accounts joined now; `opened` says this call opened the room; `meLetIn` says the person in scope was not kept out by
 *   a block, so if they did not join, the room had no place left for them.
 */
export type AdmitResult =
  | { readonly kind: 'gone' | 'waiting' | 'closed_to_you' }
  | {
      readonly kind: 'done';
      readonly joined: readonly string[];
      readonly opened: boolean;
      readonly meLetIn: boolean;
    };

/** A yes that still counts: its invitation has not lapsed, or its person is in the room already. */
export const liveYes = (invite: InviteRow, now: Date): boolean =>
  invite.answer === 'yes' && (invite.joinedAt !== undefined || invite.expiresAt.getTime() > now.getTime());

/**
 * Lets into an engine room the people who said yes and are not in it, from the scope of one of them (`me`): the person answering, or the
 * first yes-sayer the settle enters. A lapsed yes is neither counted nor let in. A person who is in a block, either way, with someone
 * in the room, or with a yes-sayer let in before them, is not let in and their answer is kept (`admission`). A forming room opens only
 * if `KS_MATCHMAKER_OPEN_AT` people can be let in at once; an open room takes the person in scope if they can be let in and there is a
 * place.
 *
 * Side effects: the room may open, its newcomers are members, and their invitations are marked joined, all in the caller's scope.
 */
export async function admitYesSayers(
  p: AdmitPorts,
  scope: PersonalScopeTx,
  input: { readonly me: string; readonly roomId: string; readonly now: Date },
): Promise<AdmitResult> {
  const { me, roomId, now } = input;
  const card = (await p.rooms.cards(scope, [roomId])).get(roomId);
  if (card === undefined) return { kind: 'gone' };
  const waiting = (await p.invites.ofRoom(scope, roomId))
    .filter((invite) => liveYes(invite, now) && invite.joinedAt === undefined)
    .sort(
      (a, b) =>
        (a.answeredAt?.getTime() ?? now.getTime()) - (b.answeredAt?.getTime() ?? now.getTime()) ||
        (a.inviteId < b.inviteId ? -1 : 1),
    )
    .map((invite) => invite.accountId);
  // Only the blocks the person in scope is part of can be known from here, in both directions. The second answer decides alone.
  const others = [...new Set([...card.memberAccountIds, ...waiting])].filter((other) => other !== me);
  const apart = new Set([...(await p.readBlocked(scope, me, others)), ...(await p.readBlockers(scope, me, others))]);
  const verdict = admission({ me, waiting, members: card.memberAccountIds, blockedWithMe: apart });
  const kept = !verdict.meIn && waiting.includes(me);
  const forming = card.status === 'forming';
  // A room that is open already takes only the person in scope: another yes-sayer who is waiting could not be judged against the
  // people in the room from here, so they are let in by their own answer.
  const toAdmit = forming ? verdict.accepted : verdict.accepted.filter((account) => account === me);
  if (toAdmit.length === 0 || (forming && !opensNow({ yes: toAdmit.length, openAt: p.openAt() })))
    return { kind: kept ? 'closed_to_you' : 'waiting' };
  const admitted = await p.rooms.admit(scope, { roomId, accountIds: toAdmit, open: true, now });
  if (admitted.kind !== 'admitted') return { kind: 'gone' };
  await p.invites.markJoined(scope, roomId, admitted.joined, now);
  return { kind: 'done', joined: admitted.joined, opened: admitted.opened, meLetIn: !kept };
}
