import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { beatsOfV3, coverFrameOfV3, type ScrollDocumentV3 } from './document.js';

const fixture = (name: string): ScrollDocumentV3 =>
  JSON.parse(
    readFileSync(new URL(`../../fixtures/documents/${name}-v3-ci.json`, import.meta.url), 'utf8'),
  ) as ScrollDocumentV3;
const document = fixture('seasons');

describe('the picture frame of a cover', () => {
  it('is the first declared picture, drawn whole: every item reached and nothing lit', () => {
    const frame = coverFrameOfV3(document);
    expect(frame?.picture.id).toBe(document.pictures[0]?.id);
    expect(frame?.state).toEqual({});
  });

  it('is not the state of the first beat that shows the picture, which may be its emptiest', () => {
    // Broad Street's first beat shows its map at step 0, before any death is tallied; the cover shows every tally.
    const broadStreet = fixture('broad-street');
    const first = broadStreet.pictures[0];
    const firstShown = beatsOfV3(broadStreet).find((beat) => beat.show?.picture === first?.id)?.show?.state;
    expect(firstShown).toEqual({ step: 0 });
    expect(coverFrameOfV3(broadStreet)?.state).toEqual({});
  });

  it('has no frame for a document with no picture, or one that no beat shows', () => {
    expect(coverFrameOfV3({ pictures: [], sections: document.sections })).toBeUndefined();
    const unshown = {
      pictures: document.pictures,
      sections: document.sections.map((s) => ({ ...s, beats: s.beats.map((b) => ({ ...b, show: undefined })) })),
    };
    expect(coverFrameOfV3(unshown as unknown as ScrollDocumentV3)).toBeUndefined();
  });
});
