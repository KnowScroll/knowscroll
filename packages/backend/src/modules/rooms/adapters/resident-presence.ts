import { sql } from 'kysely';

/**
 * Who counts as present for residents, written once (v6 5.4). A resident only ever speaks to a person it may speak to, so a person
 * is present for residents when all three hold: their 60-second lease is newer than `since`, they are a current member, and their AI
 * level is not Off. Someone who has turned the residents off may have the room open, and they count as a person in the room
 * (the "N here" header, the People panel) but not as a reason for any resident to wake, spend or speak.
 *
 * Both conditions read the aliases `presence` (`rooms.room_presence`) and `member` (`rooms.members`) joined on room and account.
 */
export const residentPresent = (since: Date) =>
  sql<boolean>`presence.last_seen_at > ${since} and member.ended_at is null and member.ai_level <> 'off'`;

/**
 * Who a scene may ask in by name: a person present for residents who also does not keep their messages out of what residents read.
 * A person who keeps theirs out is never named or answered to by a resident they have asked to leave alone.
 */
export const askableByResidents = (since: Date) => sql<boolean>`${residentPresent(since)} and member.keep_out = false`;
