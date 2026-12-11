import { describe, expect, it } from 'vitest';
import type { ScrollDocumentV3 } from '@knowscroll/scroll-model';
import { candidatePictureOf, sampleOfPicture, stepsOfPicture } from './sample.js';

/**
 * A small document v3 as the reader sees it: a mechanism with a flow picture shown by three beats (one with a scrub), a cycle shown by one,
 * and a statement shown by two. A CI fixture, never product content. Only what these functions read is set; the rest of a document is not theirs.
 */
const flow = {
  id: 'engine',
  kind: 'flow',
  title: 'The strokes of an engine',
  steps: [
    { id: 'a', label: 'Intake' },
    { id: 'b', label: 'Compression' },
    { id: 'c', label: 'Power' },
  ],
};
const cycle = {
  id: 'loop',
  kind: 'cycle',
  title: 'A loop',
  items: [
    { id: 'x', label: 'One' },
    { id: 'y', label: 'Two' },
    { id: 'z', label: 'Three' },
  ],
};
const statement = {
  id: 'number',
  kind: 'statement',
  title: 'A number',
  statement: { form: 'number', value: '4', label: 'strokes' },
};

const beat = (id: string, picture: string | undefined, state: object, extra: object = {}) => ({
  kind: 'plain',
  id,
  text: `Text of ${id}.`,
  simple: `Simple ${id}.`,
  links: [{ phrase: `phrase ${id}`, part: 'a' }],
  ...(picture === undefined ? {} : { show: { picture, state } }),
  ...extra,
});

const document = (shape: string, pictures: object[], beats: object[]): ScrollDocumentV3 =>
  ({
    title: 'How an engine works',
    shape,
    pictures,
    sections: [{ id: 's1', title: 'All', beats }],
  }) as unknown as ScrollDocumentV3;

const mechanism = document(
  'mechanism',
  [statement, flow, cycle],
  [
    beat('b1', 'number', {}),
    beat('b2', 'engine', { upTo: 1 }),
    beat('b3', 'engine', { upTo: 2 }, { control: { kind: 'scrub', label: 'Step through', along: 'steps' } }),
    beat('b4', 'loop', { upTo: 1 }),
    beat('b5', 'engine', { upTo: 3 }),
    beat('b6', 'number', {}),
  ],
);

describe('which picture of a Scroll gets a live program', () => {
  it('is the picture of kind flow, cycle or grid that the most beats show', () => {
    expect(candidatePictureOf(mechanism)).toEqual({
      pictureId: 'engine',
      title: 'The strokes of an engine',
      kind: 'flow',
      beats: 3,
    });
  });

  it('is nothing for a Scroll that is not a mechanism, or whose pictures are not of those kinds or are shown by no beat', () => {
    expect(candidatePictureOf(document('argument', [flow], [beat('b1', 'engine', { upTo: 1 })]))).toBeUndefined();
    expect(candidatePictureOf(document('story', [flow], [beat('b1', 'engine', { upTo: 1 })]))).toBeUndefined();
    expect(candidatePictureOf(document('mechanism', [statement], [beat('b1', 'number', {})]))).toBeUndefined();
    expect(candidatePictureOf(document('mechanism', [flow], [beat('b1', undefined, {})]))).toBeUndefined();
  });

  it('keeps the first declared picture on a tie', () => {
    const tie = document(
      'mechanism',
      [cycle, flow],
      [beat('b1', 'engine', { upTo: 1 }), beat('b2', 'loop', { upTo: 1 })],
    );
    expect(candidatePictureOf(tie)?.pictureId).toBe('loop');
  });
});

describe('the request for one picture', () => {
  it('lists the beats that show it in reading order with their states and linked phrases, and after a scrub the states the control reaches', () => {
    const steps = stepsOfPicture(mechanism, flow as never);
    expect(steps.map((step) => step.paragraph)).toEqual([
      'Text of b2.',
      'Text of b3.',
      undefined, // the three places the scrub of b3 can reach
      undefined,
      undefined,
      'Text of b5.',
    ]);
    expect(steps.map((step) => step.state)).toEqual([
      { upTo: 1 },
      { upTo: 2 },
      { upTo: 1 },
      { upTo: 2 },
      { upTo: 3 },
      { upTo: 3 },
    ]);
    expect(steps[0]?.links).toEqual([{ phrase: 'phrase b2', part: 'a' }]);
    expect(steps[2]?.links).toEqual([]);
  });

  it('carries the Scroll’s title and the picture as stored', () => {
    const sample = sampleOfPicture(mechanism, 'engine');
    expect(sample?.scroll).toBe('How an engine works');
    expect(sample?.picture).toEqual(flow);
    expect(sample?.steps).toHaveLength(6);
  });

  it('is nothing for a picture the document does not declare or no beat shows', () => {
    expect(sampleOfPicture(mechanism, 'nothing')).toBeUndefined();
    expect(sampleOfPicture(document('mechanism', [flow], [beat('b1', undefined, {})]), 'engine')).toBeUndefined();
  });
});
