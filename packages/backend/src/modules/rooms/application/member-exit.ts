import { RULES } from '../domain/kinds.js';
import { successorOf } from '../domain/private-rooms.js';
import type { RoomLock, RoomPorts, RoomRow } from './ports.js';

/**
 * Takes a person out of a room's places when they leave or are removed: their seat, their lease, where they left off, their read marks,
 * their votes, their place at Watch together and their questions. Their messages stay.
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
}

/**
 * What a private room does when a person has gone: with nobody left it is deleted (hidden at once, its rows purged later); when the
 * person who looked after it went, the role passes to the member who joined earliest. A room of any other kind is not touched. Runs
 * under the room's write lock after `sendOut`, so the members read here are the ones who stay.
 */
export async function settleAfterExit(
  p: RoomPorts,
  lock: RoomLock,
  room: RoomRow,
  goneAccountId: string,
): Promise<void> {
  if (RULES[room.kind].care !== 'maker') return;
  const staying = await p.rooms.currentMembers(lock);
  if (staying.length === 0) {
    await p.rooms.markDeleted(lock);
    return;
  }
  if (room.makerAccountId !== goneAccountId) return;
  const next = successorOf(staying);
  if (next !== undefined) await p.rooms.setMaker(lock, next);
}
