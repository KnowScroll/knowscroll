import { topicKey } from '../domain/grouping.js';
import { qualify, type QualifyRules } from '../domain/qualify.js';
import type { PersonRef, VisitPorts } from './ports.js';
import { isScopeBusy } from './scope-busy.js';

/**
 * Friends one person's check reads. A person with more friends than this has friends among a group's strangers that the check
 * does not see; the group is then judged as if they were strangers, which can only let a group of mostly friends through.
 */
const FRIENDS_READ_LIMIT = 1000;

/** What one person's own scope said. */
export type Visit =
  | { readonly kind: 'out' }
  | {
      readonly kind: 'in';
      /**
       * The topics the person must not be grouped on again: rooms they are in, left or were removed from (and matching's own memory
       * of those, which outlasts the room), a "not now" still cooling, and invitations that wait.
       */
      readonly avoided: ReadonlySet<string>;
      readonly relations: readonly { readonly other: string; readonly friends: boolean; readonly blocked: boolean }[];
      /** The words that name the person to the rest of a room (their handle and display name): public, and only for code to check words against. */
      readonly words: readonly string[];
      readonly handle: string;
    };

/**
 * One visit to a person's own scope, as the system actor `purpose` (`matchmaker.match`, `matchmaker.write-room` or
 * `matchmaker.settle`). It qualifies the person again from scratch (still opted in, recording on, a claimed profile, a formed planet,
 * room for another engine room, and Rooms itself) and reads their side of the pairs named: who they blocked, who blocked them (server-only, only ever
 * to leave a pair out), who their friends are, and which engine rooms they are in, left or were removed from. Nothing it returns says
 * why anyone was matched. A person whose root is busy, or who no longer qualifies, is `out`.
 */
export function makeVisit(p: VisitPorts, purpose: string) {
  return async (person: PersonRef, others: readonly string[], now: Date, rules: QualifyRules): Promise<Visit> => {
    try {
      if (!(await p.readHasRooms())(person.accountId)) return { kind: 'out' };
      const entered = await p.withScope(
        {
          universeId: person.universeId,
          privacyEpoch: person.privacyEpoch,
          actor: { kind: 'system', purpose },
        },
        async (scope): Promise<Visit> => {
          if ((await p.fenceOwn(scope)).kind !== 'active') return { kind: 'out' };
          const gate = await p.fenceRecording(scope, person.recordingGeneration);
          const optIn = await p.store.readOptIn(scope);
          const standing = await p.readEngineStanding(scope, person.accountId);
          const waiting = await p.store.waitingInvites(scope, person.accountId, now);
          const remembered = await p.store.readAvoided(scope, now);
          const inputs = await p.store.readInputs(scope);
          const people = await p.readPeople(scope, { accountIds: [person.accountId] });
          const verdict = qualify(
            {
              optedIn: optIn?.enabled === true,
              recordingOn: gate.kind === 'recording',
              profileClaimed: people.length > 0,
              formedPlanets: inputs?.planetKeys.length ?? 0,
              // An invitation not yet answered is a room the person may be about to join: it holds a place.
              engineRooms: standing.engineRooms + waiting.length,
            },
            rules,
          );
          if (verdict.kind !== 'qualified') return { kind: 'out' };
          const friends =
            others.length === 0
              ? []
              : (await p.readFriends(scope, person.accountId, { limit: FRIENDS_READ_LIMIT })).map((f) => f.accountId);
          const blockedByMe = await p.readBlocked(scope, person.accountId, others);
          // Server-only: it can only leave a pair out of a group.
          const blockedMe = await p.readBlockers(scope, person.accountId, others);
          const self = people[0]?.person;
          return {
            kind: 'in',
            avoided: new Set([
              ...standing.topics.map(topicKey),
              ...remembered.map(topicKey),
              ...waiting.flatMap((invite) => (invite.topic === undefined ? [] : [topicKey(invite.topic)])),
            ]),
            relations: others.map((other) => ({
              other,
              friends: friends.includes(other),
              blocked: blockedByMe.has(other) || blockedMe.has(other),
            })),
            words: self === undefined ? [] : [self.handle, self.displayName],
            handle: self?.handle ?? '',
          };
        },
      );
      return entered.kind === 'entered' ? entered.value : { kind: 'out' };
    } catch (error) {
      if (isScopeBusy(error)) return { kind: 'out' };
      throw error;
    }
  };
}
