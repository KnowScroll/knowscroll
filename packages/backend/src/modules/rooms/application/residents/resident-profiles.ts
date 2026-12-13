import type { RoomResidentProfile } from '@knowscroll/contracts';
import type { CastMember } from '../../domain/residents/cast.js';
import type { AiLevel } from '../../domain/membership.js';
import { nextPostAfter } from '../../domain/residents/residents.js';
import type { RoomLock, RoomPorts } from '../ports.js';

/**
 * One profile for each resident of the room (T3 "Nova's profile", v3 R-8b, D-277): who made it (the product), what it cares about,
 * how long the room it lives in has been there, when it last spoke, when it may next post and its latest posts. What it cares about
 * is the interests written with its face and checked by `checkCast`; the times are the room's ledger's, so no model writes any of the
 * rest, and a resident that has said nothing has no "last". `nextAfter` is only a time still ahead: a resident free to post has none, and the screen does not promise a post.
 *
 * A reader whose AI is Off is told nothing of what residents do on their own (D-249, D-276), so their profile keeps who made it, what
 * it cares about, the room's age, and carries no last time, no next time and no latest posts.
 */
export async function residentProfiles(
  p: RoomPorts,
  lock: RoomLock,
  cast: readonly CastMember[],
  now: Date,
  readerAiLevel: AiLevel,
): Promise<RoomResidentProfile[]> {
  const hearsOfResidents = readerAiLevel !== 'off';
  const profiles: RoomResidentProfile[] = [];
  for (const member of cast) {
    const facts = await p.feed.residentFacts(lock, member.residentId);
    const after = nextPostAfter(facts.lastFindAt, now);
    profiles.push({
      residentId: member.residentId,
      role: member.role,
      madeBy: 'KnowScroll',
      caresAbout: [...member.interests],
      roomSince: facts.roomSince.toISOString(),
      ...(!hearsOfResidents || facts.lastAt === undefined ? {} : { lastAt: facts.lastAt.toISOString() }),
      ...(!hearsOfResidents || after === undefined ? {} : { nextAfter: after.toISOString() }),
      recent: hearsOfResidents
        ? facts.recent.map((post) => ({
            discussionId: post.discussionId,
            messageId: post.messageId,
            title: post.title,
            postedAt: post.postedAt.toISOString(),
          }))
        : [],
    });
  }
  return profiles;
}
