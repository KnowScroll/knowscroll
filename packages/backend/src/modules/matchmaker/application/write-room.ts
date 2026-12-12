import { WriteRoomJobSchema, type WriteRoomJob } from '../events.js';
import { opensNow } from '../domain/lifecycle.js';
import type { PersonRef, WriteRoomPorts } from './ports.js';
import type { InviteOne } from './invite.js';
import { makeVisit } from './visit.js';

/**
 * What one writing came to. A word for logs and tests, never a person or a topic.
 * - `invited`: the room was written and this many people were asked in.
 * - `too_few`: fewer people than a room needs were asked in, so the room was deleted and nothing is left of it.
 * - `dropped`: before anything was written, people no longer qualified or a pair could not sit together, so the group is not a group.
 * - `not_covered`: the library no longer covers the topic.
 * - `not_written`: the model call failed, was refused or its answer broke a rule after its one repair: no room, and the people are
 *   grouped again the next night.
 */
export type WriteRoomOutcome =
  | { readonly kind: 'invited'; readonly invited: number }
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
 * Failure and retry: the room's ID and the model run's ID follow from the job, so a redelivery after a crash finds the room that was
 * stored (the model is not paid for twice: the harness answers from its ledger) and asks in whoever was not yet asked.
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

    // 1. Everyone is checked again, with the others of the group.
    const everyone = job.members.map((member): PersonRef => member);
    const stayers: PersonRef[] = [];
    const words: string[] = [];
    const handles: string[] = [];
    for (const person of everyone) {
      const others = everyone.filter((other) => other.accountId !== person.accountId).map((other) => other.accountId);
      const seen = await visitOf(person, others, now, rules);
      if (seen.kind === 'out') continue;
      if (seen.relations.some((relation) => relation.blocked)) return { kind: 'dropped' };
      stayers.push(person);
      words.push(...seen.words);
      handles.push(seen.handle);
    }
    if (stayers.length < rules.minGroup) return { kind: 'dropped' };

    // 2. One model call, with the topic only.
    const roomId = p.idFor(`matchmaker.room:${job.groupId}`);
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

    // 4. The invitations.
    let invited = 0;
    for (const person of stayers) if ((await inviteOne(person, { roomId, topic: job.topic })) !== 'out') invited += 1;
    if (!opensNow({ yes: invited, openAt: rules.openAt })) {
      // A room that nobody can open must leave nothing behind: not its rows, not the invitations that went out.
      await p.lifecycle.deleteForming(roomId, now);
      await p.invites.deleteForRooms([roomId]);
      return { kind: 'too_few' };
    }
    return { kind: 'invited', invited };
  };
}
