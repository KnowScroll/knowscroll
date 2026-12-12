/**
 * What a resident is, in words a profile uses (v3 R-8b, D-277). Fixed text from this catalogue, never a
 * model's: a resident's interests are what the product says it is, so nothing here can drift, claim a past or
 * pretend to be a person. Pure: no database, clock, model or network.
 */
import type { InhabitantId } from './contribution.js';
import { FEED_RULES } from './feed.js';

/** What a resident cares about. */
export interface ResidentCharacter {
  /** Two or three short topics of attention, from the resident's job. */
  readonly interests: readonly string[];
}

export const RESIDENT_CHARACTERS: Readonly<Record<InhabitantId, ResidentCharacter>> = {
  explainer: {
    interests: ['Plain explanations', 'Finds from the library', 'Where an idea comes from'],
  },
  skeptic: {
    interests: ['Strong claims', 'What the evidence says', 'Myths that stick'],
  },
};

/**
 * When a resident may next post a find, from the one it last posted: after its rest. `undefined` when it has not posted or the rest is
 * already over, so a profile says "NEXT AFTER" only for a time that is still ahead.
 */
export function nextPostAfter(lastFindAt: Date | undefined, now: Date): Date | undefined {
  if (lastFindAt === undefined) return undefined;
  const after = new Date(lastFindAt.getTime() + FEED_RULES.residentRestMs);
  return after.getTime() > now.getTime() ? after : undefined;
}
