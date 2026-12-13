import type { CastMember } from '../domain/residents/cast.js';

/** A library room as the operator defines it. The slug is its stable name; seeding twice changes nothing. */
export interface RoomSeed {
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly guidelines: string;
  readonly topic: { readonly kind: 'system' | 'planet'; readonly id: string };
  /** The residents that live in the room (D-163): an Explainer and a Skeptic always. */
  readonly cast: readonly CastMember[];
}
