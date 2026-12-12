import type { CatalogueSnapshot } from '../../content/public.js';
import type { CastMember } from '../domain/residents/cast.js';
import type { RoomSeed } from './seeds.js';

const GUIDELINES = 'Be kind, say what you are unsure about, and keep personal details out.';

/**
 * The two residents of every library room: Nova the Explainer (`r1`) and Halley the Skeptic (`r2`). They are written once, here and
 * by migration 0145, until the library rooms go (PR 9). The same faces, so a room seeded today reads like one the migration
 * backfilled.
 */
export const LIBRARY_CAST: readonly CastMember[] = [
  {
    residentId: 'r1',
    role: 'explainer',
    name: 'Nova',
    voice: 'Explains an idea plainly, with one clear example.',
    interests: ['Plain explanations', 'Finds from the library', 'Where an idea comes from'],
    colour: 'sun',
  },
  {
    residentId: 'r2',
    role: 'skeptic',
    name: 'Halley',
    voice: 'Politely asks what a strong claim rests on.',
    interests: ['Strong claims', 'What the evidence says', 'Myths that stick'],
    colour: 'lilac',
  },
];

/**
 * One room for each library system, and nothing else: no member, no message, no moderator. The
 * operator seeds this list (idempotently, by slug); people join it, and the operator names a
 * moderator for it. The AI residents are part of the room's definition and always labelled; they speak
 * when a member asks and, under the room's caps, on their own once people are talking, so a seeded room is
 * an honestly empty room.
 */
export function libraryRoomSeeds(catalogue: CatalogueSnapshot): readonly RoomSeed[] {
  return catalogue.systems().map((system) => ({
    slug: system.id,
    name: `${system.label} room`,
    description: `${system.meaning} Bring questions, Reels and half-formed ideas.`,
    guidelines: GUIDELINES,
    topic: { kind: 'system', id: system.id },
    cast: LIBRARY_CAST,
  }));
}
