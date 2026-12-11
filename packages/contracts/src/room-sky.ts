import { z } from 'zod';
import { UuidSchema } from './ids.js';
import { PublicPersonRefSchema, isPublicLabel } from './sharing.js';

/**
 * A room's sky (v3 R-5, D-174 to D-176): the stars a room earns together, the constellation seven of them make, and the
 * name the room gives it. A star is a moment the room made, not something a person owns: what is stored names an act and a
 * day and never a person, a message, a title or a time of day. Only members read a room's sky. A read adds the moment of each
 * star (R3 E5, D-341) for the reader, leaving out a person the reader blocked.
 */

/** Seven stars make a constellation. */
export const ROOM_STARS_PER_CONSTELLATION = 7;

/** Where a star sits among the seven of its constellation. A message that earned the room a star carries it (R3 F4). */
export const RoomMessageStarSchema = z.strictObject({
  place: z.number().int().min(1).max(ROOM_STARS_PER_CONSTELLATION),
});
export type RoomMessageStar = z.infer<typeof RoomMessageStarSchema>;
/** How long the room has to choose a constellation's name after its seventh star. */
export const ROOM_NAMING_HOURS = 24;
/** The longest a debate may run, in hours. */
export const ROOM_DEBATE_MAX_HOURS = 168;

/**
 * What earns a star (R3 E): a human answer marked Useful by someone else, and a debate closed by vote. An AI never earns one.
 * `daily_solved` (Spot the flaw) and `launch_finished` are stars of removed features: old rows are still read, nothing earns
 * a new one, and the migration that deletes them narrows this list.
 */
export const RoomStarActSchema = z.enum(['answer_useful', 'debate_closed', 'daily_solved', 'launch_finished']);
export type RoomStarAct = z.infer<typeof RoomStarActSchema>;

const Counter = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const ConstellationNameSchema = z.string().min(1).max(40).refine(isPublicLabel);

/**
 * The sky as a station draws it: `lit` stars of `of` in the constellation being made now, how many constellations the room
 * has finished, and where that one is. `forming` has fewer than seven; `naming` has seven and a vote open; `named` has
 * seven and a name. `constellationName` is the room's latest chosen name, so a station keeps its name while the next
 * constellation forms. A room that has finished one glows (`finished` of one or more) whatever it is making next.
 */
export const RoomSkySchema = z
  .strictObject({
    lit: z.number().int().min(0).max(ROOM_STARS_PER_CONSTELLATION),
    of: z.literal(ROOM_STARS_PER_CONSTELLATION),
    state: z.enum(['forming', 'naming', 'named']),
    finished: Counter,
    constellationName: ConstellationNameSchema.optional(),
  })
  .refine(
    (sky) =>
      (sky.state === 'forming' ? sky.lit < ROOM_STARS_PER_CONSTELLATION : sky.lit === ROOM_STARS_PER_CONSTELLATION) &&
      (sky.state === 'forming' || sky.finished >= 1) &&
      (sky.state !== 'named' || sky.constellationName !== undefined),
  );
export type RoomSky = z.infer<typeof RoomSkySchema>;

/**
 * One star, for a member who reads the sky (R3 E5): the act, the UTC day and the constellation it belongs to, and the moment
 * that earned it where the room may be told. A star still holds no account: the moment is read from the act's own rows when
 * the sky is read, so what it names is what those rows show this reader now.
 *
 * - `by`: the person whose answer was marked useful (R3 names them). Absent when that person is blocked by the reader, the
 *   answer was removed or its author's account is gone. Who marked it is never said (D-168).
 * - `title`: the debate that closed, by the title rules of a topic (D-168).
 * - `played`: how many people answered the Launch. The podium is gone after the night (D-221), so no one is named.
 * - `opens`: the discussion a tap opens, present only when this reader may read it.
 */
export const RoomStarSchema = z
  .strictObject({
    act: RoomStarActSchema,
    day: z.iso.date(),
    constellation: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    by: PublicPersonRefSchema.optional(),
    title: z.string().min(1).max(80).refine(isPublicLabel).optional(),
    played: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
    opens: z.strictObject({ discussionId: UuidSchema }).optional(),
  })
  .refine(
    (star) =>
      (star.by === undefined || star.act === 'answer_useful') &&
      (star.title === undefined || star.act === 'debate_closed') &&
      (star.played === undefined || star.act === 'launch_finished') &&
      (star.opens === undefined || star.act === 'answer_useful' || star.act === 'debate_closed'),
  );
export type RoomStar = z.infer<typeof RoomStarSchema>;

/**
 * The name vote of a finished constellation: three names from code word lists and when the vote closes. Counts per name
 * appear only to a member who has voted (`yourVote`), as for a poll, and never say who chose what.
 */
export const RoomNamingSchema = z
  .strictObject({
    constellation: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    candidates: z.tuple([ConstellationNameSchema, ConstellationNameSchema, ConstellationNameSchema]),
    closesAt: z.iso.datetime(),
    yourVote: z.number().int().min(0).max(2).optional(),
    votes: z.tuple([Counter, Counter, Counter]).optional(),
  })
  // Counts are held back until the reader has voted, whatever a server or a client does.
  .refine((naming) => (naming.votes === undefined) === (naming.yourVote === undefined));
export type RoomNaming = z.infer<typeof RoomNamingSchema>;

/** One side of a debate and, once the reader has voted or the debate closed, how many chose it. */
const DebateSideSchema = z.strictObject({
  text: z.string().min(1).max(60).refine(isPublicLabel),
  votes: Counter.optional(),
});

/**
 * A debate on a topic (R3 B and E): two sides, a close time, and a vote a member may change until then. Tallies show to
 * a member who voted and to everyone once it closed; a tie has no winner. Closing it earns the room a star when at least
 * two different people voted.
 */
export const RoomDebateSchema = z
  .strictObject({
    sides: z.tuple([DebateSideSchema, DebateSideSchema]),
    closesAt: z.iso.datetime(),
    state: z.enum(['open', 'closed']),
    yourVote: z.enum(['a', 'b']).optional(),
    winner: z.enum(['a', 'b']).optional(),
  })
  // A tally shows (on both sides or neither) only to a reader who voted or once the debate closed; a winner only once it closed.
  .refine((debate) => {
    const counted = debate.sides.map((side) => side.votes !== undefined);
    const mayCount = debate.state === 'closed' || debate.yourVote !== undefined;
    return counted.every((has) => has === mayCount) && (debate.winner === undefined || debate.state === 'closed');
  });
export type RoomDebate = z.infer<typeof RoomDebateSchema>;

/** What a person starting a debate gives: two different short sides and how long it runs. */
export const NewDebateSchema = z
  .strictObject({
    sides: z.tuple([z.string().min(1).max(60).refine(isPublicLabel), z.string().min(1).max(60).refine(isPublicLabel)]),
    closesInHours: z.number().int().min(1).max(ROOM_DEBATE_MAX_HOURS),
  })
  .refine((debate) => debate.sides[0].toLowerCase() !== debate.sides[1].toLowerCase());
export type NewDebate = z.infer<typeof NewDebateSchema>;
