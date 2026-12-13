import { topicKey, type Topic } from '../domain/grouping.js';
import { inviteWindow } from '../domain/lifecycle.js';
import { qualify } from '../domain/qualify.js';
import type { InviteOutcome, InvitePorts, PersonRef } from './ports.js';

/** Asks one person into a room: the system actor `purpose` enters their own scope, and the invitation and its notice commit together. */
export type InviteOne = (
  person: PersonRef,
  room: { readonly roomId: string; readonly topic: Topic },
) => Promise<InviteOutcome>;

/**
 * Sends one invitation (v6 5.3), the last step before a person sees a room. Under the person's own scope it qualifies them once more
 * (opted in, recording on, a claimed profile, room for another engine room, the topic still in what matching read of them and not a
 * topic of a room they are in, left or were removed from, or a "not now" still cooling), then stores the invitation, which lapses after `KS_MATCHMAKER_INVITE_DAYS`,
 * and leaves a `match_invite` notice unless the person turned "Tell me when I'm matched" off. The notice holds the room and no reason.
 *
 * Safe to run twice: an invitation exists once for a person and room, and a second run writes no second notice.
 */
export function makeInviteOne(p: InvitePorts, purpose: string): InviteOne {
  return async (person, room) => {
    const now = p.now();
    const rules = p.rules();
    const entered = await p.withScope(
      {
        universeId: person.universeId,
        privacyEpoch: person.privacyEpoch,
        actor: { kind: 'system', purpose },
      },
      async (scope): Promise<InviteOutcome> => {
        if ((await p.fenceOwn(scope)).kind !== 'active') return 'out';
        const waiting = await p.store.waitingInvites(scope, person.accountId, now);
        if (waiting.some((invite) => invite.roomId === room.roomId)) return 'exists';
        const gate = await p.fenceRecording(scope, person.recordingGeneration);
        const optIn = await p.store.readOptIn(scope);
        const inputs = await p.store.readInputs(scope);
        const standing = await p.readEngineStanding(scope, person.accountId);
        const remembered = await p.store.readAvoided(scope, now);
        const people = await p.readPeople(scope, { accountIds: [person.accountId] });
        const verdict = qualify(
          {
            optedIn: optIn?.enabled === true,
            recordingOn: gate.kind === 'recording',
            profileClaimed: people.length > 0,
            formedPlanets: inputs?.planetKeys.length ?? 0,
            engineRooms: standing.engineRooms + waiting.length,
          },
          rules,
        );
        if (verdict.kind !== 'qualified') return 'out';
        const held = room.topic.kind === 'planet' ? inputs?.planetKeys : inputs?.systemKeys;
        if (held?.includes(room.topic.id) !== true) return 'out';
        if (standing.topics.some((topic) => topicKey(topic) === topicKey(room.topic))) return 'out';
        if (remembered.some((topic) => topicKey(topic) === topicKey(room.topic))) return 'out';
        if (waiting.some((invite) => invite.topic !== undefined && topicKey(invite.topic) === topicKey(room.topic)))
          return 'out';
        const window = inviteWindow(now, rules.inviteDays);
        const stored = await p.invites.insert(scope, person.accountId, {
          inviteId: p.idFor(`matchmaker.invite:${room.roomId}:${person.accountId}`),
          roomId: room.roomId,
          topic: room.topic,
          ...window,
        });
        if (stored === 'exists') return 'exists';
        if (optIn?.notifyMatch !== false)
          await p.notices.record(
            scope,
            [{ accountId: person.accountId, kind: 'match_invite', roomId: room.roomId }],
            now,
          );
        return 'invited';
      },
    );
    return entered.kind === 'entered' ? entered.value : 'out';
  };
}
