import { WriteRoomJobSchema, type WriteRoomJob } from '../events.js';
import { opensNow } from '../domain/lifecycle.js';
import type { PersonRef, WriteRoomPorts } from './ports.js';
import type { InviteOne } from './invite.js';
import { isScopeBusy } from './scope-busy.js';
import { makeVisit } from './visit.js';

/**
 * What one writing came to. A word for logs and tests, never a person or a topic.
 * - `invited`: the room is stored and this many people have been asked in. `busy` of the group had their personal root held too long to
 *   be asked just now: the next delivery of the job, or the settle's top-up once the room is open, asks them.
 * - `too_few`: fewer people than a room needs were asked in, so the room was deleted and nothing is left of it.
 * - `dropped`: before anything was written, people no longer qualified or a pair could not sit together, so the group is not a group;
 *   or the room this job wrote is no longer waiting for people (it was deleted, or it rests or was closed).
 * - `not_covered`: the library no longer covers the topic.
 * - `not_written`: the model call failed, was refused or its answer broke a rule after its one repair: no room, and the people are
 *   grouped again the next night.
 */
export type WriteRoomOutcome =
  | { readonly kind: 'invited'; readonly invited: number; readonly busy: number }
  | { readonly kind: 'too_few' | 'dropped' | 'not_covered' | 'not_written' };

/** Worker consumer of `matchmaker.write-room`. */
export type WriteRoom = (job: unknown, signal: AbortSignal) => Promise<WriteRoomOutcome>;

/**
 * Writes one engine room for one proposed group and asks its people in (v6 5.3).
 *
 * 1. Each person's own scope is visited as the system actor `matchmaker.write-room` and they are qualified again, together with the
 *    others of the group. A person who no longer qualifies is left out; a blocked pair, or fewer people than a group needs, ends the
 *    job with no room, and the people are grouped again the next night.
 * 2. One model call (outside every transaction) writes the room from the topic's catalogue title and description alone: it is
 *    told no name, no reading and no count of anyone. The words it is checked against (the people's handles and names) stay in code.
 *    Code then checks every word; the harness gives one repair; a draft that still breaks a rule is no room at all.
 * 3. The room is stored as `forming`: invisible to everyone until two people say yes.
 * 4. Each person is asked in under their own scope, where they are qualified once more and the invitation and its notice commit
 *    together. If fewer than `KS_MATCHMAKER_OPEN_AT` could be asked in, the room is deleted again.
 *
 * Failure and retry: the room's ID and the model run's ID follow from the job. A redelivery looks the room up by its ID before it does
 * anything else: a room that is stored (a crash after step 3, or after some of step 4) is not written again, so the model is not paid
 * for twice and its closed run is not asked again, and whoever was not yet asked is asked in now; a room that is no longer waiting
 * for people (deleted, resting or closed) ends the job with nothing done. A person whose root is busy does not stop the others.
 */
export function makeWriteRoom(p: WriteRoomPorts, inviteOne: InviteOne): WriteRoom {
  const visitOf = makeVisit(p, 'matchmaker.write-room');
  return async (input, signal) => {
    const job: WriteRoomJob = WriteRoomJobSchema.parse(input);
    const rules = p.rules();
    const now = p.now();
    const catalogue = await p.catalogue.current();
    const concept = catalogue.concept(job.topic.id);
    const expectedKind = job.topic.kind === 'planet' ? 'topic' : 'system';
    if (concept === undefined || concept.retired || !concept.servable || concept.kind !== expectedKind)
      return { kind: 'not_covered' };

    const roomId = p.idFor(`matchmaker.room:${job.groupId}`);
    const everyone = job.members.map((member): PersonRef => member);
    const stored = await p.lifecycle.find(roomId);
    if (stored === 'over') return { kind: 'dropped' };

    let stayers: readonly PersonRef[] = everyone;
    if (stored === undefined) {
      // 1. Everyone is checked again, with the others of the group.
      const checked: PersonRef[] = [];
      const words: string[] = [];
      const handles: string[] = [];
      for (const person of everyone) {
        const others = everyone.filter((other) => other.accountId !== person.accountId).map((other) => other.accountId);
        const seen = await visitOf(person, others, now, rules);
        if (seen.kind === 'out') continue;
        if (seen.relations.some((relation) => relation.blocked)) return { kind: 'dropped' };
        checked.push(person);
        words.push(...seen.words);
        handles.push(seen.handle);
      }
      if (checked.length < rules.minGroup) return { kind: 'dropped' };
      stayers = checked;

      // 2. One model call, with the topic only.
      const written = await p.writeRoom(
        {
          runId: p.idFor(`matchmaker.write-room:${job.groupId}`),
          topic: { title: concept.label, description: concept.meaning },
          facts: { memberHandles: handles.filter((handle) => handle !== ''), memberWords: words },
        },
        signal,
      );
      if (written.kind !== 'written') return { kind: 'not_written' };

      // 3. The room, invisible until it opens.
      await p.lifecycle.createForming({
        roomId,
        topic: job.topic,
        name: written.room.name,
        description: written.room.description,
        kit: written.room.kit,
        cast: written.room.cast,
        madeFor: stayers.length,
        now,
      });
    }

    // 4. The invitations. Each person is asked under their own scope; one whose root is busy is left for the next delivery or the
    // top-up, and the rest are asked all the same.
    let invited = 0;
    let busy = 0;
    for (const person of stayers) {
      try {
        if ((await inviteOne(person, { roomId, topic: job.topic })) !== 'out') invited += 1;
      } catch (error) {
        if (!isScopeBusy(error)) throw error;
        busy += 1;
      }
    }
    // A room that nobody can open must leave nothing behind: not its rows, not the invitations that went out. People who are only busy
    // may still be asked, so they count. A room that has opened is never taken back.
    if (stored !== 'open' && !opensNow({ yes: invited + busy, openAt: rules.openAt })) {
      await p.lifecycle.deleteForming(roomId, now);
      await p.invites.deleteForRooms([roomId]);
      return { kind: 'too_few' };
    }
    return { kind: 'invited', invited, busy };
  };
}
