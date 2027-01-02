import { ROOM_PRESENCE_LEASE_MS } from '@knowscroll/contracts';
import type { PersonalScopeTx } from '../../../identity/public.js';
import { roomAcceptsPosts } from '../../domain/membership.js';
import { RULES } from '../../domain/kinds.js';
import { roleOfTrigger } from '../../domain/residents/roles.js';
import { STARTER_QUIET_MS, waitFor } from '../../domain/residents/router.js';
import { triggerOfPersonMessage, type SpeechTrigger } from '../../domain/residents/triggers.js';
import { residentOfRoleIn, type RoomLock, type RoomPorts, type RoomRow } from '../ports.js';

/** Two faces are enough to tell "only the author is here" from "someone else is too". */
const FACES_NEEDED = 2;

/**
 * Queues the check of whether a resident answers a message, to run once the wait people are owed is over (D-164).
 * It only schedules: the router decides at that time, from what the room looks like then. Nothing is queued unless
 * residents are on in this world, the room has the resident the trigger asks for, and the message reads as a
 * question or a strong claim; an idle room therefore queues nothing and makes no call. Called in the transaction
 * that stores the message, so the job and the message commit together or not at all.
 */
export async function scheduleCastCheck(
  p: RoomPorts,
  scope: PersonalScopeTx,
  lock: RoomLock,
  message: {
    readonly room: RoomRow;
    readonly discussionId: string;
    readonly messageId: string;
    readonly authorAccountId: string;
    readonly text: string;
    readonly now: Date;
    readonly starterGreeting?: boolean;
    readonly previousHumanAt?: Date | undefined;
  },
): Promise<void> {
  if (!p.residentsEnabled) return;
  const trigger =
    message.starterGreeting === true &&
    (message.previousHumanAt === undefined ||
      message.now.getTime() - message.previousHumanAt.getTime() >= STARTER_QUIET_MS)
      ? 'conversation_starter'
      : triggerOfPersonMessage(message.text);
  if (trigger === undefined || residentOfRoleIn(message.room, roleOfTrigger(trigger)) === undefined) return;
  const here = await p.presence.freshForResidents(
    lock,
    new Date(message.now.getTime() - ROOM_PRESENCE_LEASE_MS),
    FACES_NEEDED,
  );
  const onlyAuthorHere = here.every((account) => account === message.authorAccountId);
  await queueCastDue(p, scope, {
    roomId: lock.roomId,
    discussionId: message.discussionId,
    causeMessageId: message.messageId,
    trigger,
    startAfter: new Date(message.now.getTime() + waitFor(trigger, onlyAuthorHere)),
  });
}

/** Queues a check at `startAfter` under the scope's own universe and epoch. */
export function queueCastDue(
  p: RoomPorts,
  scope: PersonalScopeTx,
  check: {
    readonly roomId: string;
    readonly discussionId: string;
    readonly causeMessageId: string;
    readonly trigger: SpeechTrigger;
    readonly startAfter: Date;
    readonly round?: number;
  },
): Promise<void> {
  return p.enqueueCastDue(
    scope,
    {
      v: 1,
      universeId: scope.authority.universeId,
      privacyEpoch: scope.authority.privacyEpoch,
      roomId: check.roomId,
      discussionId: check.discussionId,
      causeMessageId: check.causeMessageId,
      trigger: check.trigger,
      round: check.round ?? 0,
    },
    check.startAfter,
  );
}

/** The slot, in milliseconds, within which a room's look at whether a scene or a greeting begins is queued once: two minutes. */
export const SCENE_LOOK_SLOT_MS = 2 * 60_000;

/**
 * Queues the look at whether a scene or a greeting begins in a room where a person is (v6 5.4). It is queued by a presence beat: the
 * client renews the lease every 25 seconds while the room is open, so a room nobody has open queues nothing and a room somebody has
 * open queues at most one look for each slot of two minutes (the job's ID is the room and the slot, so a second beat of the same slot,
 * or of another member, or a redelivery, queues nothing more). It only schedules: the router decides when the job runs, from what the
 * room looks like then, and the job makes no call. Nothing is queued unless residents are on in this world, the room's kind has
 * residents and the room has some.
 *
 * Called in the transaction of the beat, so the job and the lease commit together or not at all. The code that makes an engine room
 * (v6 PR 7) calls it too, right after the room and its cast exist, so the first person who arrives is welcomed without waiting a beat.
 */
export async function scheduleSceneLook(
  p: Pick<RoomPorts, 'residentsEnabled' | 'enqueueSceneDue'>,
  scope: PersonalScopeTx,
  room: Pick<RoomRow, 'roomId' | 'kind' | 'status'> & { readonly cast: readonly unknown[] },
  now: Date,
): Promise<void> {
  if (!p.residentsEnabled || !RULES[room.kind].residents || room.cast.length === 0) return;
  if (!roomAcceptsPosts(room.status)) return;
  await p.enqueueSceneDue(scope, {
    v: 1,
    universeId: scope.authority.universeId,
    privacyEpoch: scope.authority.privacyEpoch,
    roomId: room.roomId,
    slot: Math.floor(now.getTime() / SCENE_LOOK_SLOT_MS),
  });
}
