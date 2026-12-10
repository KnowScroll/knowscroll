import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { describePicture, DESCRIPTION_MAX_CHARS } from './describe.js';
import { Link } from './document.js';
import { orderedItems, partIds, pictureDataIssues, pictureStateIssues, revealCount } from './picture-rules.js';
import { Picture, PictureState, PICTURE_KINDS, type PictureKind } from './pictures.js';

/**
 * The committed samples of the seven newer picture kinds (`fixtures/pictures/new-kinds-v3-ci.json`): each a real picture
 * of a published Scroll, converted from the round 6 prototype, with the paragraphs that show it, their states and linked
 * phrases. The gallery draws them later, so each must be a picture the validator admits, in states it admits.
 */
interface Sample {
  readonly key: string;
  readonly kind: PictureKind;
  readonly picture: unknown;
  readonly beats: readonly {
    readonly id: string;
    readonly text: string;
    readonly state: unknown;
    readonly links: readonly unknown[];
  }[];
  readonly adaptations?: readonly string[];
}

const file = JSON.parse(
  readFileSync(new URL('../../fixtures/pictures/new-kinds-v3-ci.json', import.meta.url), 'utf8'),
) as { readonly samples: readonly Sample[] };

const NEWER: readonly PictureKind[] = PICTURE_KINDS.slice(6);

describe('the newer picture kinds fixtures', () => {
  it('has every one of the seven kinds, two or three samples each', () => {
    for (const kind of NEWER) {
      const count = file.samples.filter((sample) => sample.kind === kind).length;
      expect(count, kind).toBeGreaterThanOrEqual(2);
      expect(count, kind).toBeLessThanOrEqual(3);
    }
    expect(file.samples.length).toBe(16);
    expect(new Set(file.samples.map((sample) => sample.key)).size).toBe(file.samples.length);
  });

  describe.each(file.samples.map((sample) => [sample.key, sample] as const))('%s', (_key, sample) => {
    const parsed = Picture.safeParse(sample.picture);

    it('is a picture of its kind that the schema and the data rules admit', () => {
      expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
      const picture = Picture.parse(sample.picture);
      expect(picture.kind).toBe(sample.kind);
      expect(pictureDataIssues(picture, 'picture')).toEqual([]);
    });

    it('is shown in states it can be in, with phrases that occur once in their paragraph and name its parts', () => {
      const picture = Picture.parse(sample.picture);
      const parts = new Set(partIds(picture));
      for (const beat of sample.beats) {
        const state = PictureState.parse(beat.state);
        expect(pictureStateIssues(picture, state, `beats.${beat.id}`), beat.id).toEqual([]);
        for (const raw of beat.links) {
          const link = Link.parse(raw);
          expect(beat.text.split(link.phrase).length - 1, `${beat.id}: ${link.phrase}`).toBe(1);
          expect(parts.has(link.part), `${beat.id}: ${link.part}`).toBe(true);
        }
      }
    });

    it('has items to walk, a text version in bounds, and a text for every state it is shown in', () => {
      const picture = Picture.parse(sample.picture);
      expect(orderedItems(picture).length).toBeGreaterThan(0);
      expect(revealCount(picture)).toBeGreaterThan(0);
      for (const beat of sample.beats) {
        const text = describePicture(picture, PictureState.parse(beat.state));
        expect(text.length, beat.id).toBeGreaterThan(0);
        expect(text.length, beat.id).toBeLessThanOrEqual(DESCRIPTION_MAX_CHARS);
      }
    });

    it('lists what the product shape could not keep, when it could not keep something', () => {
      for (const adaptation of sample.adaptations ?? []) expect(adaptation.length).toBeGreaterThan(10);
    });
  });
});
