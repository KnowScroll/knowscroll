import { ROOM_PRESENCE_LEASE_MS } from '@knowscroll/contracts';
import type { CheckPersonalOwnerActive, PersonalAuthority, PersonalScopeTx } from '../../../identity/public.js';
import { RULES } from '../../domain/kinds.js';
import { roomAcceptsPosts } from '../../domain/membership.js';
import { routeGreeting, routeScene } from '../../domain/residents/scene.js';
import type { SceneDueJob } from '../../events.js';
import type { RoomLock, RoomPorts, RoomRow } from '../ports.js';

/** The worker's consumer of `rooms.scene-due`. */
export type SceneDue = (job: SceneDueJob) => Promise<void>;

export interface SceneDuePorts extends RoomPorts {
  readonly ownerActive: CheckPersonalOwnerActive;
}

/** Who is present for residents is read from fresh leases; two or three are enough to tell none from some. */
const PEOPLE_READ = 3;
/** A scene still queued or still holding its plan after this long is taken to be lost: its lines take minutes, never an hour. */
const SCENE_LAPSES_AFTER_MS = 60 * 60_000;

/**
 * The look at a room that has someone in it (v6 5.4): does its residents' scene begin now, or its welcome? A presence beat queues it
 * once for each room and slot of two minutes (`scheduleSceneLook`); this decides from what the room looks like at the time it runs, in
 * the order the pure rules say, and the first steps make no read of the library and no call. A yes writes the scene's first row in the
 * ledger and queues the planning call (`rooms.scene-pass`); a cap's no is a quiet row; anything else writes nothing.
 *
 * Authority: the worker acts as a system actor for the universe of the member whose beat queued it, only to take the room lock in the
 * blueprint's order and to stop when that person is gone. The room is locked FOR UPDATE, so the caps and the quarter hour are counted
 * exactly, and the window's ID makes the same window decided once however many looks run.
 *
 * Failure/retry: a redelivery finds the scene's row and lets go. A lost job costs nothing: the next beat queues another.
 */
export function makeSceneDue(p: SceneDuePorts): SceneDue {
  const settings = p.residentSettings.scene;

  /** The welcome of an engine room that nobody has spoken in, if it is time. Returns whether the room was welcomed or refused. */
  async function welcome(
    scope: PersonalScopeTx,
    lock: RoomLock,
    job: SceneDueJob,
    room: RoomRow,
    discussionId: string,
    now: Date,
    presentPeople: number,
  ): Promise<'decided' | 'not_welcomed'> {
    const turnId = p.idFor(`rooms-welcome:${job.roomId}`);
    const [existing, newest, listeners, scopeSpent, typingUntil, counts] = await Promise.all([
      p.ai.readScene(lock, turnId),
      p.discussions.messages(lock, discussionId, { limit: 1 }),
      p.cast.listeners(lock),
      p.cast.scopeSpent(lock, now),
      p.cast.typingUntil(lock, discussionId, now),
      p.ai.capCounts(lock, {
        now,
        residentId: room.cast.find((member) => member.role === 'explainer')?.residentId,
        authorAccountId: null,
      }),
    ]);
    const decision = routeGreeting({
      now,
      room: {
        open: roomAcceptsPosts(room.status),
        welcomes: RULES[room.kind].join === 'engine',
        residents: room.cast.map((member) => ({ residentId: member.residentId, role: member.role })),
        listeners,
      },
      presentPeople,
      scopeSpent,
      roomEmpty: newest.length === 0,
      decidedBefore: existing !== undefined,
      counts,
      typingUntil,
    });
    if (decision.kind === 'drop' || decision.kind === 'wait') return 'not_welcomed';
    const refused = decision.kind === 'refuse';
    const inserted = await p.ai.insertScene(lock, {
      turnId,
      discussionId,
      residentId: refused
        ? (room.cast.find((member) => member.role === 'explainer')?.residentId ?? 'r1')
        : decision.speaker,
      trigger: 'room_opened',
      decision: refused ? { kind: 'refused', cap: decision.cap } : { kind: 'allowed' },
      counts: decision.counts,
      // A welcome is one line: nothing is held back for it.
      reservedLines: 0,
      now,
    });
    if (inserted && !refused)
      await p.enqueueScenePass(scope, {
        v: 1,
        universeId: scope.authority.universeId,
        privacyEpoch: scope.authority.privacyEpoch,
        roomId: job.roomId,
        turnId,
        line: 0,
        round: 0,
        speakers: [decision.speaker],
        maxLines: 1,
      });
    return 'decided';
  }

  return async (job) => {
    const authority: PersonalAuthority = {
      universeId: job.universeId,
      privacyEpoch: job.privacyEpoch,
      actor: { kind: 'system', purpose: 'rooms.scene-due' },
    };
    await p.withScope(authority, async (scope) => {
      if (!p.residentsEnabled || !(await p.ownerActive(scope))) return;
      const lock = await p.rooms.lock(scope, job.roomId, 'write');
      if (!lock) return;
      const room = await p.rooms.roomRow(lock);
      if (!RULES[room.kind].residents || room.cast.length === 0) return;
      const general = await p.discussions.general(lock);
      if (general === undefined) return;
      const now = p.now();
      // A scene whose jobs were lost does not hold the room's allowance or its quarter hour open for ever.
      await p.ai.lapseScenes(lock, new Date(now.getTime() - SCENE_LAPSES_AFTER_MS), now);
      const since = new Date(now.getTime() - ROOM_PRESENCE_LEASE_MS);
      const present = await p.presence.freshForResidents(lock, since, PEOPLE_READ);
      // Nobody here a resident may speak to (a person whose AI is Off is no reason to wake): nothing is read, nothing is written and
      // nothing is asked of a model.
      if (present.length === 0) return;
      if ((await welcome(scope, lock, job, room, general.discussionId, now, present.length)) === 'decided') return;

      const turnId = p.idFor(`rooms-scene:${job.roomId}:${String(Math.floor(now.getTime() / settings.everyMs))}`);
      const [listeners, askable, scopeSpent, lastHumanAt, facts, typingUntil, counts, existing] = await Promise.all([
        p.cast.listeners(lock),
        p.cast.askInCandidates(lock, since, 1),
        p.cast.scopeSpent(lock, now),
        p.discussions.lastMessageAt(lock),
        p.cast.sceneFacts(lock, now),
        p.cast.typingUntil(lock, general.discussionId, now),
        p.ai.capCounts(lock, { now, residentId: undefined, authorAccountId: null }),
        p.ai.readScene(lock, turnId),
      ]);
      const decision = routeScene(
        {
          now,
          room: {
            open: roomAcceptsPosts(room.status),
            residents: room.cast.map((member) => ({ residentId: member.residentId, role: member.role })),
            listeners,
          },
          presentPeople: present.length,
          askablePeople: askable.length,
          scopeSpent,
          rates: p.residentSettings.allowance,
          lastHumanAt,
          lastSceneAt: facts.lastSceneAt,
          afterScene: facts.afterScene,
          decidedBefore: existing !== undefined,
          counts,
          residentLastHour: facts.residentLastHour,
          typingUntil,
        },
        settings,
      );
      // A drop writes nothing; a hold waits for the next beat, which is at most two minutes away.
      if (decision.kind === 'drop' || decision.kind === 'wait') return;
      const refused = decision.kind === 'refuse';
      const opener = refused ? room.cast[0]!.residentId : decision.opener;
      const inserted = await p.ai.insertScene(lock, {
        turnId,
        discussionId: general.discussionId,
        residentId: opener,
        trigger: 'scene',
        decision: refused ? { kind: 'refused', cap: decision.cap } : { kind: 'allowed' },
        counts: decision.counts,
        // The lines after the first are held against the allowance and the hour from this moment, so a find decided while the scene
        // is planned or said cannot spend what it needs.
        reservedLines: refused ? 0 : decision.maxLines - 1,
        now,
      });
      if (inserted && !refused)
        await p.enqueueScenePass(scope, {
          v: 1,
          universeId: scope.authority.universeId,
          privacyEpoch: scope.authority.privacyEpoch,
          roomId: job.roomId,
          turnId,
          line: 0,
          round: 0,
          speakers: [...decision.speakers],
          maxLines: decision.maxLines,
        });
    });
  };
}
