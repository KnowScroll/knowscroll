import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  negotiate,
  negotiateV2,
  negotiateV3,
  parseDocument,
  parseDocumentV2,
  parseDocumentV3,
} from '@knowscroll/scroll-model';
import { canRenderOutline, canRenderScroll, isScrollDocumentV3, renderOutlineOf } from './render-scroll.js';

/** scroll-model's labelled CI fixtures: a Scroll v1, a v2 with a stage and a document v3. Not product content. */
const fixture = (name: string): unknown =>
  JSON.parse(
    readFileSync(new URL(`../../../../../scroll-model/fixtures/documents/${name}.json`, import.meta.url), 'utf8'),
  );

const v1 = fixture('attention-slowly');
const v2 = fixture('seasons-stage-ci');
const v3 = fixture('seasons-v3-ci');

/** Every v1 block the fixtures use, plus the named schemas: what a client that can draw them declares. */
const declaring = (...schemas: string[]) => ({
  documentSchemas: schemas,
  blocks: Object.fromEntries(
    ['fallback', 'paragraph', 'subheading', 'list', 'quote', 'callout', 'disclosure', 'diagram', 'figure'].map(
      (type) => [type, [1]],
    ),
  ),
});

/**
 * The v3 fixture with its last picture, a chart of three planets, replaced by a curve with the same three parts, so every
 * beat that shows or links it still holds: a document v3 with a picture of a kind added in #895.
 */
const v3WithCurve = (() => {
  const stored = v3 as { pictures: unknown[] };
  const curve = {
    id: 'leans',
    kind: 'curve',
    title: 'How far each planet leans',
    x: { label: 'Planet' },
    y: { label: 'Lean' },
    curves: [{ id: 'trend', shape: 'rise' }],
    items: [
      { id: 'earth', label: 'Earth', note: 'Seasons as we know them.', at: 2 },
      { id: 'mars', label: 'Mars', note: 'Seasons like ours, nearly twice as long.', at: 5 },
      { id: 'uranus', label: 'Uranus', note: 'Each pole in turn has the Sun overhead.', at: 9 },
    ],
    lines: [],
    reveal: 'all',
  };
  return { ...stored, pictures: [...stored.pictures.slice(0, 2), curve] };
})();

describe('whether a client can be given a stored Scroll document', () => {
  it('serves a document v3 only to a client that declares scroll-document.v3', () => {
    expect(canRenderScroll(v3, declaring('scroll-document.v1', 'scroll-document.v3'))).toBe(true);
    expect(canRenderScroll(v3, declaring('scroll-document.v1'))).toBe(false);
    expect(canRenderScroll(v3, declaring('scroll-document.v1', 'scroll-document.v2'))).toBe(false);
  });

  it('still serves a v2 only to a client that declares scroll-document.v2, and a v1 to a client with the baseline', () => {
    expect(canRenderScroll(v2, declaring('scroll-document.v2'))).toBe(true);
    expect(canRenderScroll(v2, declaring('scroll-document.v1', 'scroll-document.v3'))).toBe(false);
    expect(canRenderScroll(v1, declaring('scroll-document.v1'))).toBe(true);
  });

  it('is false for capabilities that do not parse, and for a stored document that does not', () => {
    expect(canRenderScroll(v3, { documentSchemas: [] })).toBe(false);
    expect(canRenderScroll(v3, null)).toBe(false);
    expect(canRenderScroll({ ...(v3 as object), title: 'x' }, declaring('scroll-document.v3'))).toBe(false);
    expect(canRenderScroll({ ...(v3 as object), sections: [] }, declaring('scroll-document.v3'))).toBe(false);
    expect(canRenderScroll(undefined, declaring('scroll-document.v3'))).toBe(false);
  });

  it('serves a stored v2 whose stage names any kit, the stored Earth & sky one included: the code defines none (#835)', () => {
    const stored = v2 as { stage: { kit: string; states: { state: unknown }[] } };
    const states = stored.stage.states.map((entry, index) => ({ ...entry, state: { old: `word ${String(index)}` } }));
    // transit.v1, tides.v1 and star.v1 (#799), greenhouse.v1 and circulation.v1 (#802), nerve.v1 (#809), black-hole.v1 (#832), starlight.v1 (#834) and earth-sky.v1 (#835) were deleted from the code; stage and main still store Scrolls that name them.
    for (const kit of [
      'gone.v1',
      'transit.v1',
      'tides.v1',
      'star.v1',
      'greenhouse.v1',
      'circulation.v1',
      'nerve.v1',
      'black-hole.v1',
      'starlight.v1',
      'earth-sky.v1',
    ])
      expect(canRenderScroll({ ...stored, stage: { kit, states } }, declaring('scroll-document.v2')), kit).toBe(true);
    // The stored document as it is, with Earth & sky's own words, serves too.
    expect(canRenderScroll(stored, declaring('scroll-document.v2'))).toBe(true);
    expect(canRenderScroll({ ...stored, stage: { kit: 'constructor', states } }, declaring('scroll-document.v2'))).toBe(
      false,
    );
  });

  it('serves a document v3 with a newer picture kind only to a client that declares the kind (#895)', () => {
    const v3Only = declaring('scroll-document.v1', 'scroll-document.v3');
    const ALL = [
      'statement',
      'flow',
      'cycle',
      'grid',
      'chart',
      'plan',
      'curve',
      'scatter',
      'timeline',
      'links',
      'slots',
      'exchange',
      'amounts',
    ];
    expect(parseDocumentV3(v3WithCurve).kind).toBe('valid');
    // A client that says nothing of picture kinds draws the first six, as every client did before the others existed.
    expect(canRenderScroll(v3, v3Only)).toBe(true);
    expect(canRenderScroll(v3WithCurve, v3Only)).toBe(false);
    expect(canRenderScroll(v3WithCurve, { ...v3Only, pictureKinds: ALL.slice(0, 6) })).toBe(false);
    expect(canRenderScroll(v3WithCurve, { ...v3Only, pictureKinds: ALL })).toBe(true);
    expect(
      canRenderScroll(v3WithCurve, { ...v3Only, pictureKinds: ['curve', 'cycle', 'grid', 'chart', 'future'] }),
    ).toBe(true);
    expect(canRenderScroll(v3, { ...v3Only, pictureKinds: ['curve'] })).toBe(false);
    // A v1 and a v2 are not affected by what a client declares of picture kinds.
    expect(canRenderScroll(v1, { ...declaring('scroll-document.v1'), pictureKinds: [] })).toBe(true);
    expect(canRenderScroll(v2, { ...declaring('scroll-document.v2'), pictureKinds: [] })).toBe(true);
  });

  it('names a document v3 by its declared schema', () => {
    expect(isScrollDocumentV3(v3)).toBe(true);
    expect(isScrollDocumentV3(v2)).toBe(false);
    expect(isScrollDocumentV3(null)).toBe(false);
  });

  it('decides from the outline exactly what negotiation decides from the whole document', () => {
    /** The verdict of scroll-model itself, on the whole parsed document. */
    const negotiated = (stored: unknown, capabilities: unknown): boolean => {
      const [one, two, three] = [parseDocument(stored), parseDocumentV2(stored), parseDocumentV3(stored)];
      if (one.kind === 'valid') return negotiate(one.document, capabilities).kind === 'negotiated';
      if (two.kind === 'valid') return negotiateV2(two.document, capabilities).kind === 'negotiated';
      return three.kind === 'valid' && negotiateV3(three.document, capabilities).kind === 'negotiated';
    };
    const documents = [
      ...['weight-other-worlds', 'spring-neap-tides', 'attention-slowly'].map(fixture),
      ...['seasons-stage-ci', 'scale-chart-blocks-ci', 'sort-fork-blocks-ci'].map(fixture),
      ...['seasons-v3-ci', 'fence-v3-ci', 'broad-street-v3-ci'].map(fixture),
      v3WithCurve,
      { ...(v3 as object), sections: [] },
      {},
      null,
    ];
    const schemas = ['scroll-document.v1', 'scroll-document.v2', 'scroll-document.v3'];
    const blocks = [
      declaring().blocks,
      { fallback: [1], paragraph: [1], subheading: [1] },
      { paragraph: [1] },
      { fallback: [2], paragraph: [1], subheading: [1] },
    ];
    const pictureKinds = [undefined, [], ['curve'], ['statement', 'flow', 'cycle', 'grid', 'chart', 'plan', 'curve']];
    const clients: unknown[] = [null, 'everything', { documentSchemas: [], blocks: {} }];
    for (let mask = 1; mask < 2 ** schemas.length; mask += 1)
      for (const declared of blocks)
        for (const kinds of pictureKinds)
          clients.push({
            documentSchemas: schemas.filter((_, index) => mask & (1 << index)),
            blocks: declared,
            ...(kinds === undefined ? {} : { pictureKinds: kinds }),
          });
    const verdicts = { yes: 0, no: 0 };
    for (const [index, document] of documents.entries()) {
      const outline = renderOutlineOf(document);
      for (const client of clients) {
        const expected = negotiated(document, client);
        verdicts[expected ? 'yes' : 'no'] += 1;
        const decided = outline !== undefined && canRenderOutline(outline, client);
        expect(decided, `${String(index)} ${JSON.stringify(client)}`).toBe(expected);
      }
    }
    expect(verdicts.yes).toBeGreaterThan(100);
    expect(verdicts.no).toBeGreaterThan(100);
  });
});
