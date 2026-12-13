import type { PersonalScopeTx } from '../../identity/public.js';
import type { NewNotice } from '../../notices/public.js';
import type { EnteredRoom } from './gate.js';
import type { RoomPorts } from './ports.js';

/**
 * Leaves a `member_joined` notice for each current member of a private room who asked to hear of everything in it ("All
 * messages") when a person accepts an invitation and comes in. Only a private room does this: it is small, and its members chose
 * each other. A member who blocked the person who came in is left out without a trace, so the newcomer can never tell. Runs in
 * the join's transaction after the member row is written, so a join that fails leaves no notice.
 */
export async function tellJoined(p: RoomPorts, scope: PersonalScopeTx, entered: EnteredRoom, now: Date): Promise<void> {
  const { lock, owner, standing } = entered;
  if (standing.room.kind !== 'private') return;
  const members = (await p.rooms.currentMembers(lock))
    .map((member) => member.accountId)
    .filter((accountId) => accountId !== owner.accountId);
  if (members.length === 0) return;
  const settings = await p.rooms.notifyAmong(lock, members);
  const listening = members.filter((accountId) => settings.get(accountId) === 'all');
  if (listening.length === 0) return;
  const blockedTheJoiner = await p.blockers(scope, owner.accountId, listening);
  const notices: NewNotice[] = listening
    .filter((accountId) => !blockedTheJoiner.has(accountId))
    .map((accountId) => ({
      accountId,
      kind: 'member_joined',
      roomId: lock.roomId,
      actor: { kind: 'person', accountId: owner.accountId },
    }));
  if (notices.length > 0) await p.notices.record(scope, notices, now);
}
