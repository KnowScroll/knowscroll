import type { PersonalScopeTx } from '../../identity/public.js';
import { RULES } from '../domain/kinds.js';
import { successorOf } from '../domain/private-rooms.js';
import type { RoomLock, RoomPorts, RoomRow } from './ports.js';

/**
 * Takes a person out of a room's places when they leave or are removed: their seat, their lease, where they left off, their read marks,
 * their votes, their place at Watch together and their questions, and the invite link they made, which was theirs to give. Their messages
 * stay.
 */
export async function sendOut(
  p: RoomPorts,
  lock: RoomLock,
  accountId: string,
  by: 'left' | 'removed',
  now: Date,
): Promise<void> {
  await p.rooms.end(lock, accountId, by, now);
  await p.presence.clear(lock, accountId);
  await p.positions.forget(lock, accountId);
  await p.channels.forgetMember(lock, accountId);
  await p.posts.forgetMember(lock, accountId);
  await p.sky.forgetMember(lock, accountId);
  await p.watches.forgetMember(lock, accountId);
  await p.questions.forgetMember(lock, accountId);
  await p.links.revokeMadeBy(lock, accountId, now);
}

/**
 * Deletes a room: it is hidden from everyone at once, and the job that removes its rows is queued in the same transaction, so a delete
 * that fails leaves neither. The only way a room ends, whether its maker deletes it or its last member leaves.
 */
export async function deleteRoomNow(p: RoomPorts, scope: PersonalScopeTx, lock: RoomLock): Promise<void> {
  await p.rooms.markDeleted(lock, p.now());
  await p.enqueuePurgeRoom(scope, { v: 1, roomId: lock.roomId });
}

/**
 * What a private room does when a person has gone: with nobody left it is deleted (hidden at once, its rows purged by a job); when the
 * person who looked after it went, the role passes to the member who joined earliest. A room of any other kind is not touched. Runs
 * under the room's write lock after `sendOut`, so the members read here are the ones who stay.
 */
export async function settleAfterExit(
  p: RoomPorts,
  scope: PersonalScopeTx,
  lock: RoomLock,
  room: RoomRow,
  goneAccountId: string,
): Promise<void> {
  if (RULES[room.kind].care !== 'maker') return;
  const staying = await p.rooms.currentMembers(lock);
  if (staying.length === 0) {
    await deleteRoomNow(p, scope, lock);
    return;
  }
  if (room.makerAccountId !== goneAccountId) return;
  const next = successorOf(staying);
  if (next !== undefined) await p.rooms.setMaker(lock, next);
}
