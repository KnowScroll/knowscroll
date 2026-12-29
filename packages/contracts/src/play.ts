import { oc } from '@orpc/contract';
import { z } from 'zod';
import { LocalId } from './content.js';
import { AssetIdSchema } from './ids.js';

/**
 * What a person earned when Scrolls still had questions (D-063, D-188): landmarks, and the days of this week they played. No Scroll has a
 * question any more (D-536), so nothing is added; the Universe goes on showing what is there. It is shown back to the person and exported to
 * them, and never feeds ranking, planning, evidence, formation or places.
 */

/** The finish of a landmark: gold for a right Final call, plain for any other. */
export const LandmarkTierSchema = z.enum(['gold', 'plain']);

/** A landmark a person earned: its stable key, the name they saw, and its finish. */
export const EarnedLandmarkSchema = z.strictObject({
  key: LocalId,
  name: z.string().min(4).max(40),
  tier: LandmarkTierSchema,
});

/**
 * One landmark in the person's own list: which Scroll revision it was earned on, and when.
 * `topicId` is the public catalogue topic the Scroll is about, so the Universe can set the landmark
 * on that topic's planet once it has formed (D-084, D-214). It is absent when the Scroll can no
 * longer be read, and then the landmark waits in the tray. It says nothing about the person.
 */
export const LandmarkListEntrySchema = EarnedLandmarkSchema.extend({
  assetId: AssetIdSchema,
  revision: z.number().int().min(1),
  earnedAt: z.iso.datetime(),
  topicId: z
    .string()
    .min(1)
    .max(160)
    .regex(/^[a-z0-9][a-z0-9._-]{0,159}$/)
    .optional(),
});

/** The person's own landmarks, newest first. Their own and none else's. */
export const ReadLandmarksResponseSchema = z.strictObject({
  landmarks: z.array(LandmarkListEntrySchema).max(200),
});

/** Days of an Orbit that close it (D-087). One number, kept here so the screen and the server cannot differ. */
export const ORBIT_DAYS_TO_CLOSE = 3;

/**
 * The person's weekly Orbit (D-087, D-215): how many days of this week they played a Scroll's calls,
 * out of three. A week is Monday to Sunday in the person's own time zone. It is text, never a ring, a
 * streak or a loss: a missed week removes nothing, and the next Monday begins at zero.
 */
export const OrbitSchema = z.strictObject({
  /** Distinct days this week on which the person locked a call, 0 to 7. */
  days: z.number().int().min(0).max(7),
  goal: z.literal(ORBIT_DAYS_TO_CLOSE),
  /** The Monday this week began, as `YYYY-MM-DD` in the person's time zone. */
  weekStart: z.iso.date(),
  /** Three days or more this week. */
  closed: z.boolean(),
});

/**
 * The time zone names the person's days. An IANA name from the device; a name the server does not
 * know is read as UTC, never refused, so a read always answers.
 */
export const ReadOrbitRequestSchema = z.strictObject({
  timeZone: z.string().min(1).max(64).optional(),
});

export const ReadOrbitResponseSchema = z.strictObject({ orbit: OrbitSchema });

export type LandmarkTier = z.infer<typeof LandmarkTierSchema>;
export type EarnedLandmark = z.infer<typeof EarnedLandmarkSchema>;
export type Orbit = z.infer<typeof OrbitSchema>;
export type ReadOrbitRequest = z.infer<typeof ReadOrbitRequestSchema>;
export type ReadOrbitResponse = z.infer<typeof ReadOrbitResponseSchema>;
export type ReadLandmarksResponse = z.infer<typeof ReadLandmarksResponseSchema>;

function post<I extends z.ZodType, O extends z.ZodType>(path: `/v1/play/${string}`, input: I, output: O) {
  return oc
    .route({ method: 'POST', path, successStatus: 200, tags: ['play'] })
    .input(input)
    .output(output);
}

export const playContract = {
  /** The person's own landmarks, each with the catalogue topic it belongs to. A read, so it works while recording is paused. */
  readLandmarks: post('/v1/play/landmarks/read', z.strictObject({}), ReadLandmarksResponseSchema),
  /** This week's Orbit, for the Universe's text. A read, so it works while recording is paused. */
  readOrbit: post('/v1/play/orbit/read', ReadOrbitRequestSchema, ReadOrbitResponseSchema),
};
