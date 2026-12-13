/**
 * What a member can ask of a resident, and which resident it asks for (D-167). No database, clock or model.
 * An asked turn has its own bounds (`contribution.ts`); it never counts against the unprompted caps (`router.ts`).
 */
import type { ResidentRole } from './roles.js';

/** The plain ask of a discussion, a pointed one, or an @name in a message. */
export type AskKind = 'ask' | 'challenge' | 'other_side' | 'about' | 'mention';
/** The asks that point at one message. */
export type TargetedAskKind = 'challenge' | 'other_side' | 'about';

/** The role an ask is for: the Skeptic tests or argues against a message; the Explainer answers it. */
export function residentForAsk(kind: TargetedAskKind): ResidentRole {
  return kind === 'about' ? 'explainer' : 'skeptic';
}

/** The ask kinds that point at a message the turn is about: every kind but the plain ask. */
export type PointedAskKind = Exclude<AskKind, 'ask'>;

/** The pointed kind of a turn's ask, or none for a plain ask and for a turn that was not asked. */
export const pointedKind = (kind: AskKind | null): PointedAskKind | undefined =>
  kind === null || kind === 'ask' ? undefined : kind;
