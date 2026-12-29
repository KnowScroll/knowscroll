import { describe, expect, it } from 'vitest';
import { MANCHESTER, MANCHESTER_PARTS } from '../../../../../scroll-model/src/scroll/test-support/manchester.js';
import { citingPartsOf } from './citing-parts.js';

const evidence = {
  provenanceVersion: 'scroll-provenance.v3',
  claims: [{ claimId: 'c1', quote: 'The moon pulls the sea.', support: 'documented' }],
  citations: [{ partId: 'b1', claimIds: ['c1', 'c-unknown'] }],
};

describe('the parts a person can point at in a stored Scroll', () => {
  it('are the paragraphs of a story', () => {
    expect(citingPartsOf(MANCHESTER, undefined).map(({ id, text }) => ({ id, text }))).toEqual(
      MANCHESTER_PARTS.paragraphs.map(({ id, text }) => ({ id, text })),
    );
  });

  it('are the beats of a v3, with the passages they cite and without a claim that is not there', () => {
    const document = {
      schemaVersion: 'scroll-document.v3',
      sections: [
        { id: 's1', beats: [{ id: 'b1', kind: 'plain', text: 'Orrin pulls the sea.' }] },
        { id: 's2', beats: [{ id: 'b2', kind: 'plain', text: 'Twice a day.' }] },
      ],
    };
    expect(citingPartsOf(document, evidence)).toEqual([
      { id: 'b1', text: 'Orrin pulls the sea.', passages: ['The moon pulls the sea.'] },
      { id: 'b2', text: 'Twice a day.', passages: [] },
    ]);
  });

  it('are the stops of a v2 that are read, without their headings and without a stop that was a question', () => {
    const document = {
      schemaVersion: 'scroll-document.v2',
      stops: [
        {
          id: 'one',
          blocks: [
            { type: 'heading', text: 'Tides' },
            { type: 'text', text: 'Orrin pulls the sea.' },
            { type: 'text', text: 'Twice a day.' },
          ],
        },
        { id: 'two', call: { question: 'Which way?' } },
      ],
    };
    expect(citingPartsOf(document, undefined)).toEqual([
      { id: 'one', text: 'Orrin pulls the sea. Twice a day.', passages: [] },
    ]);
  });

  it.each([[undefined], [null], ['text'], [{}], [{ schemaVersion: 'scroll-document.v1', sections: [{ blocks: [] }] }]])(
    'are none in a document that has none of them (%j)',
    (document) => {
      expect(citingPartsOf(document, evidence)).toEqual([]);
    },
  );
});
