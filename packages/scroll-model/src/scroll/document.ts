import { LanguageTag, LocalId, OpaqueId, plainText, Revision, Sha256Hex } from '../primitives.js';
import { Staging } from '../stage/language.js';
import { z } from '../zod.js';

/**
 * A Scroll: a short true story in paragraphs, and what the picture above them shows. Nothing else is part of it. What a reader can do
 * with it (keep, share, ask, go on to the next Part) belongs to the app, and what it rests on (passages, sources) is stored beside it
 * and never sent to a reader.
 */
export const SCROLL_SCHEMA = 'scroll-document.v4';

/** The hash is SHA-256 of the canonical JSON of the document without its `integrity`. */
export const INTEGRITY_METHOD = 'canonical-json-sha256.v1';

/** What still is a Scroll. How long one should be is the writer's business and asked of the writer. */
export const SCROLL_SIZE = {
  paragraphs: { min: 6, max: 24 },
  paragraphLetters: 400,
  titleLetters: 60,
  dekLetters: 140,
  questions: { min: 1, max: 3 },
  /** The whole document, pictures included. A careful drawing is some 20 KB, and packed for the way a story of 120 KB is one of 25. */
  bytes: 192 * 1024,
} as const;

/** The id is what a kept place, a shared moment, a question and the reading record name. It never changes and never moves to other words. */
export const Paragraph = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('told'),
    id: LocalId,
    text: plainText(1, SCROLL_SIZE.paragraphLetters),
    /** The few words an eye that only skims should catch, exactly as they stand in the text. They are set in bold. */
    strong: z.array(plainText(1, 60)).max(3),
  }),
  /** Somebody's own words, and who said them. */
  z.strictObject({
    kind: z.literal('quote'),
    id: LocalId,
    text: plainText(3, SCROLL_SIZE.paragraphLetters),
    by: plainText(2, 80),
  }),
]);
export type Paragraph = z.infer<typeof Paragraph>;

export const Scroll = z.strictObject({
  schemaVersion: z.literal(SCROLL_SCHEMA),
  assetId: OpaqueId,
  revision: Revision,
  language: LanguageTag,
  explanationUnitId: OpaqueId,
  /** Its place in a series of Parts, when it is one. */
  series: z.strictObject({ seriesId: OpaqueId, part: z.number().int().min(1).max(99) }).optional(),
  title: plainText(3, SCROLL_SIZE.titleLetters),
  /** One line under the title, on the cover, on cards and in search. */
  dek: plainText(10, SCROLL_SIZE.dekLetters),
  paragraphs: z.array(Paragraph).min(SCROLL_SIZE.paragraphs.min).max(SCROLL_SIZE.paragraphs.max),
  staging: Staging,
  /** What a reader may want to ask, offered in the Ask sheet and nowhere in the story. */
  questions: z.array(plainText(8, 90)).min(SCROLL_SIZE.questions.min).max(SCROLL_SIZE.questions.max),
  integrity: z.strictObject({ method: z.literal(INTEGRITY_METHOD), sha256: Sha256Hex }),
});
export type Scroll = z.infer<typeof Scroll>;

/** A Scroll before it is sealed. */
export type ScrollParts = Omit<Scroll, 'integrity'>;
