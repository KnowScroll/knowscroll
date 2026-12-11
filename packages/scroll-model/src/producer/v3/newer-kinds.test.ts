import { describe, expect, it } from 'vitest';
import type { Claim, ProductionRecord, Source } from '../../internal/provenance.js';
import { validDocumentV3 } from '../../test-support/v3-fixtures.js';
import { beatsOfV3, type ScrollDocumentV3 } from '../../v3/document.js';
import { validateDocumentV3 } from '../../v3/validate.js';
import { Picture } from '../../v3/pictures.js';
import { pictureFieldsOf } from './copy-loose.js';
import {
  compileEditorialV3,
  evidenceIssues,
  pictureFields,
  pictureFigures,
  pictureTexts,
  pictureUnit,
  SCROLL_AUTHORING_V3_VERSION,
  type AuthoredBeatV3,
  type AuthoredScrollV3,
} from './editorial.js';
import { looseNumberIssuesV3 } from './number-loose.js';

/*
 * The seven picture kinds added in #895 are walked by the producer's copy and number checks the way a chart is: every
 * text a reader reads, and every figure as a point read against the passages a picture cites. The writer cannot make
 * these kinds yet (its schema is separate), so these tests drive the checks with the pictures themselves.
 */

const timeline = Picture.parse({
  id: 'dates',
  kind: 'timeline',
  title: 'Three dates',
  caption: 'Dates from the sources.',
  axis: { label: 'When it began', from: '1400', to: '1900' },
  items: [
    { id: 'one', label: 'Early', note: 'The first sign.', when: '15th century', at: '1400', until: '1600' },
    { id: 'two', label: 'Middle', at: '1781' },
  ],
});

const links = Picture.parse({
  id: 'net',
  kind: 'links',
  title: 'A network',
  layout: 'columns',
  groups: [{ label: 'Cues' }, { label: 'Labels' }],
  nodes: [
    { id: 'ring', label: 'Ringed texture', note: 'A cue.', group: 0 },
    { id: 'fish', label: 'Starfish', group: 1 },
  ],
  links: [{ id: 'link-one', from: 'ring', to: 'fish', note: 'A strong link.', label: 'strong', value: '0.7' }],
});

const amounts = Picture.parse({
  id: 'energy',
  kind: 'amounts',
  title: 'Where it goes',
  unit: 'million tonnes',
  nodes: [
    { id: 'in', label: 'Coming in', note: 'The source.' },
    { id: 'out', label: 'Going out' },
  ],
  flows: [
    { id: 'first', to: 'in', value: '340', label: 'Arrives' },
    { id: 'second', from: 'in', to: 'out', value: '1,000', note: 'Most of it.' },
  ],
});

const curve = Picture.parse({
  id: 'loss',
  kind: 'curve',
  title: 'A curve',
  x: { label: 'Step size' },
  y: { label: 'Loss' },
  curves: [{ id: 'main', shape: 'bowl', label: 'One run' }],
  items: [{ id: 'low', label: 'The low point', note: 'Here.', at: 5 }],
  lines: [{ id: 'floor', axis: 'x', at: 5, label: 'the floor' }],
  reveal: 'all',
});

const scatter = Picture.parse({
  id: 'stars',
  kind: 'scatter',
  title: 'Stars',
  x: { label: 'Temperature', low: 'hotter', high: 'cooler' },
  y: { label: 'Brightness' },
  groups: [{ id: 'band', label: 'The band', at: { x: 5, y: 5 }, extent: 'large', form: 'band', count: 20 }],
  items: [{ id: 'main', label: 'Main sequence', group: 'band' }],
});

const slots = Picture.parse({
  id: 'merge',
  kind: 'slots',
  title: 'Merges',
  layout: 'grid',
  columns: 2,
  rowTitle: 'Queries',
  colTitle: 'Keys',
  rowLabels: ['Q1', 'Q2'],
  colLabels: ['K1', 'K2'],
  frames: [
    {
      id: 'raw',
      label: 'Raw',
      note: 'Before.',
      cells: [{ value: 'a' }, { value: 'b' }, { value: 'c' }, { value: 'd' }],
    },
    { id: 'soft', label: 'Soft', cells: [{ value: 'e' }, { value: 'f' }, { value: 'g' }, { value: 'h' }] },
  ],
});

const exchange = Picture.parse({
  id: 'shake',
  kind: 'exchange',
  title: 'A handshake',
  parties: [
    { id: 'you', label: 'Your browser', note: 'The client.' },
    { id: 'site', label: 'Server' },
  ],
  messages: [{ id: 'hello', from: 'you', to: 'site', label: 'Hello', note: 'The first word.' }],
});

const fieldNames = (picture: Picture, chartValues = true): string[] =>
  pictureFields(picture, chartValues).map((entry) => entry.field);

describe('pictureFields of the newer kinds', () => {
  it('names every text of a curve and of a scatter', () => {
    expect(fieldNames(curve)).toEqual([
      'title',
      'x axis label',
      'y axis label',
      'curve 1 label',
      'item 1 label',
      'item 1 note',
      'line 1 label',
    ]);
    expect(fieldNames(scatter)).toEqual([
      'title',
      'x axis label',
      'x axis low',
      'x axis high',
      'y axis label',
      'group 1 label',
      'item 1 label',
    ]);
  });

  it('names every text of a timeline, and its dates only as figures to judge', () => {
    expect(fieldNames(timeline)).toEqual([
      'title',
      'caption',
      'axis label',
      'axis start',
      'axis end',
      'item 1 label',
      'item 1 note',
      'item 1 when',
      'item 1 date',
      'item 1 end date',
      'item 2 label',
      'item 2 date',
    ]);
    expect(fieldNames(timeline, false)).toEqual([
      'title',
      'caption',
      'axis label',
      'item 1 label',
      'item 1 note',
      'item 1 when',
      'item 2 label',
    ]);
  });

  it('names every text of a network, with its headings, nodes and links', () => {
    expect(fieldNames(links, false)).toEqual([
      'title',
      'group 1 label',
      'group 2 label',
      'node 1 label',
      'node 1 note',
      'node 2 label',
      'link 1 label',
      'link 1 note',
    ]);
    expect(fieldNames(links)).toContain('link 1 value');
  });

  it('names every text of slots, the titles, the row and column names, each frame and each cell', () => {
    expect(fieldNames(slots)).toEqual([
      'title',
      'row title',
      'column title',
      'row 1 name',
      'row 2 name',
      'column 1 name',
      'column 2 name',
      'frame 1 label',
      'frame 1 note',
      'frame 1 cell 1 value',
      'frame 1 cell 2 value',
      'frame 1 cell 3 value',
      'frame 1 cell 4 value',
      'frame 2 label',
      'frame 2 cell 1 value',
      'frame 2 cell 2 value',
      'frame 2 cell 3 value',
      'frame 2 cell 4 value',
    ]);
  });

  it('names every text of an exchange and of an amounts picture, with its unit', () => {
    expect(fieldNames(exchange)).toEqual([
      'title',
      'party 1 label',
      'party 1 note',
      'party 2 label',
      'message 1 label',
      'message 1 note',
    ]);
    expect(fieldNames(amounts, false)).toEqual([
      'title',
      'unit',
      'node 1 label',
      'node 1 note',
      'node 2 label',
      'flow 1 label',
      'flow 2 note',
    ]);
    expect(pictureTexts(amounts)).toContain('million tonnes');
    expect(pictureTexts(amounts)).toContain('1,000');
    expect(pictureTexts(amounts, false)).not.toContain('1,000');
  });
});

describe('pictureFigures and pictureUnit', () => {
  it('lists every figure a picture holds, with where it is', () => {
    expect(pictureFigures(timeline).map((figure) => `${figure.path}=${figure.value}`)).toEqual([
      'axis.from=1400',
      'axis.to=1900',
      'items.0.at=1400',
      'items.0.until=1600',
      'items.1.at=1781',
    ]);
    expect(pictureFigures(links).map((figure) => `${figure.path}=${figure.value}`)).toEqual(['links.0.value=0.7']);
    expect(pictureFigures(amounts).map((figure) => `${figure.path}=${figure.value}`)).toEqual([
      'flows.0.value=340',
      'flows.1.value=1,000',
    ]);
    for (const picture of [curve, scatter, slots, exchange]) expect(pictureFigures(picture)).toEqual([]);
  });

  it('names the unit of the pictures that have one', () => {
    expect(pictureUnit(amounts)).toBe('million tonnes');
    expect(pictureUnit(timeline)).toBeUndefined();
    expect(pictureUnit(links)).toBeUndefined();
  });
});

/** An authored Scroll with only what the evidence rules read: one picture citing one claim, and nothing else. */
function authoredWith(picture: Picture): AuthoredScrollV3 {
  return {
    kicker: 'Fixture',
    title: 'A title with words',
    dek: 'A dek with some words in it.',
    framing: { kind: 'factual' },
    misconception: { kind: 'none' },
    pictures: [{ picture, cites: ['claim'] }],
    sections: [],
    asides: [],
    takeaway: { text: 'Something to sum up.', cites: ['claim'] },
    askSuggestions: [],
  } as unknown as AuthoredScrollV3;
}

const codes = (issues: readonly { code: string; path: string }[]): string[] =>
  issues.map((issue) => `${issue.code} ${issue.path}`);

describe('evidenceIssues over the newer kinds', () => {
  const claims = (quote: string): ReadonlyMap<string, string> => new Map([['claim', quote]]);
  const strict = { figures: 'strict' } as const;

  it('reads a timeline date as a point: the cited passage must write it, and the date goes where the passage has it', () => {
    const passage =
      'In the 15th century the first signs appear in 1400 and last until 1600, and the plague returns in 1781, around 1900.';
    expect(evidenceIssues(authoredWith(timeline), claims(passage), strict)).toEqual([]);
    expect(
      codes(
        evidenceIssues(
          authoredWith(timeline),
          claims('In the 15th century things happened in 1400, 1600, 1900.'),
          strict,
        ),
      ),
    ).toEqual(['authoring_number_not_in_evidence pictures.0.items.1.at']);
  });

  it('reads a link value and a flow value the same way, with the magnitude word of the unit', () => {
    expect(codes(evidenceIssues(authoredWith(links), claims('The link is strong.'), strict))).toEqual([
      'authoring_number_not_in_evidence pictures.0.links.0.value',
    ]);
    expect(evidenceIssues(authoredWith(links), claims('The link is 0.7 strong.'), strict)).toEqual([]);
    const passage = 'Some 340 million tonnes arrive and 1,000 million tonnes leave.';
    expect(evidenceIssues(authoredWith(amounts), claims(passage), strict)).toEqual([]);
    // The passage writes the figure without the word the unit opens with.
    expect(
      codes(
        evidenceIssues(authoredWith(amounts), claims('Some 340 tonnes arrive and 1,000 tonnes leave.'), strict),
      ).filter((entry) => entry.includes('.flows.')),
    ).toEqual([
      'authoring_number_not_in_evidence pictures.0.flows.0.value',
      'authoring_number_not_in_evidence pictures.0.flows.1.value',
    ]);
  });

  it('holds the unit of an amounts picture to the words of its passages, as a chart’s', () => {
    const issues = evidenceIssues(authoredWith(amounts), claims('Some 340 and 1,000 kilos move.'), {
      figures: 'editorial',
    });
    expect(codes(issues)).toContain('authoring_number_not_in_evidence pictures.0.picture.unit');
  });

  it('judges a figure as prose in editorial mode, where a person wrote it', () => {
    expect(
      codes(evidenceIssues(authoredWith(timeline), claims('The 15th century began in 1400 and ended in 1600.'))),
    ).toEqual(['authoring_number_not_in_evidence pictures.0']);
    expect(
      evidenceIssues(authoredWith(timeline), claims('The 15th century and 1400, 1600, 1781 and 1900 are the years.')),
    ).toEqual([]);
  });

  it('says in a detail that it is a picture, not a chart, and where a passage has the figure', () => {
    const handles = new Map([['claim', 'e1']]);
    const [issue] = evidenceIssues(
      authoredWith(timeline),
      claims('In the 15th century things happened in 1400, 1600, 1900.'),
      {
        ...strict,
        handles,
      },
    );
    expect(issue?.detail).toContain('The value of the date of item 2, "1781"');
    expect(issue?.detail).toContain('is in none of the offered passages');
    const [chartLike] = evidenceIssues(
      authoredWith(
        Picture.parse({
          id: 'bars',
          kind: 'chart',
          title: 'Bars',
          form: 'bars',
          values: 'shown',
          points: [
            { id: 'one', label: 'One', value: '5' },
            { id: 'two', label: 'Two', value: '6' },
          ],
          marks: [],
        }),
      ),
      claims('There were 5 of them.'),
      { ...strict, handles },
    );
    expect(chartLike?.path).toBe('pictures.0.points.1.value');
  });

  it('finds nothing to judge in a picture of words only', () => {
    for (const picture of [curve, scatter, slots, exchange])
      expect(evidenceIssues(authoredWith(picture), claims('Words only.'), strict)).toEqual([]);
  });
});

describe('the loose copy and number checks over the newer kinds', () => {
  it('reads the strings of a picture as a reply gave it, named as the compile names them', () => {
    const fields = (picture: Picture) =>
      pictureFieldsOf(picture as unknown as Record<string, unknown>).map((entry) => entry.field);
    expect(fields(timeline)).toEqual([
      'title',
      'caption',
      'axis label',
      'item 1 label',
      'item 1 note',
      'item 1 when',
      'item 2 label',
    ]);
    expect(fields(links)).toEqual(fieldNames(links, false));
    expect(fields(amounts)).toEqual(fieldNames(amounts, false));
    expect(fields(scatter)).toEqual(fieldNames(scatter, false));
    expect(fields(exchange)).toEqual(fieldNames(exchange, false));
    expect(fields(curve)).toEqual(fieldNames(curve, false));
    expect(fields(slots)).toEqual(fieldNames(slots, false));
  });

  it('finds a figure no passage holds in a picture that is not (yet) a valid reply', () => {
    const offered = [
      { handle: 'e1', text: 'In the 15th century things happened in 1400, 1600 and 1900.' },
      { handle: 'e2', text: 'The plague returned in 1781.' },
    ];
    const reply = { pictures: [{ ...timeline, cites: ['e1'], extra: true }] };
    const found = looseNumberIssuesV3(reply, offered);
    expect(found.map((issue) => issue.path)).toEqual(['pictures.0.items.1.at']);
    expect(found[0]?.detail).toBe(
      'The value of the date of item 2, "1781", is not in the passages this picture cites, but e2 states it that way: cite e2.',
    );
    const amountsReply = {
      pictures: [{ ...amounts, cites: ['e1'] }],
    };
    // The unit opens with "million", which these passages do not write: the values and the unit are found.
    expect(
      looseNumberIssuesV3(amountsReply, [{ handle: 'e1', text: 'Some 340 tonnes and 1,000 tonnes.' }]).map(
        (issue) => issue.path,
      ),
    ).toEqual(['pictures.0', 'pictures.0.unit', 'pictures.0.flows.0.value', 'pictures.0.flows.1.value']);
    expect(
      looseNumberIssuesV3({ pictures: [{ ...links, cites: ['e1'] }] }, [{ handle: 'e1', text: 'Only 0.7 here.' }]),
    ).toEqual([]);
  });
});

describe('the editorial compile of a document with a picture of a newer kind', () => {
  /** The kettle document with its first picture, a flow, replaced by a picture of a newer kind that has the same four parts. */
  function authoredWith(replacement: Record<string, unknown>): AuthoredScrollV3 {
    const document: ScrollDocumentV3 = validDocumentV3({
      pictures: [Picture.parse(replacement), ...validDocumentV3().pictures.slice(1)],
    });
    const numberOf = new Map(beatsOfV3(document).map((beat, index) => [beat.id, index + 1]));
    const cite = (beatId: string): string[] => (beatId === 'beat-9' ? ['c-steam'] : ['c-heat']);
    return {
      schemaVersion: SCROLL_AUTHORING_V3_VERSION,
      theme: document.theme,
      kicker: document.kicker,
      title: document.title,
      dek: document.dek,
      shape: document.shape,
      framing: document.framing,
      misconception: document.misconception,
      pictures: document.pictures.map((picture) => ({
        picture,
        cites: picture.id === 'boil-point' ? ['c-boil'] : ['c-heat'],
      })),
      sections: document.sections.map((section) => ({
        title: section.title,
        beats: section.beats.map((beat): AuthoredBeatV3 => {
          const { id, ...own } = beat;
          return { ...own, cites: cite(id) };
        }),
      })),
      asides: document.asides.map((aside) => ({
        kind: aside.kind,
        title: aside.title,
        text: aside.text,
        beat: numberOf.get(aside.anchorBeat) ?? 1,
        collapsed: aside.collapsed,
        cites: aside.id === 'aside-limits' ? ['c-steam'] : ['c-heat'],
      })),
      takeaway: { text: document.takeaway, cites: ['c-heat', 'c-boil'] },
      askSuggestions: document.askSuggestions,
    };
  }

  const claim = (claimId: string, quote: string, sourceId: string): Claim => ({
    claimId,
    statement: quote,
    quote,
    sourceId,
    truthState: 'documented',
  });
  const source = (sourceId: string): Source => ({
    sourceId,
    title: `A fictional source called ${sourceId}`,
    url: `https://example.test/${sourceId}`,
    snapshotSha256: 'a'.repeat(64),
    retrievedAt: '2026-11-01T00:00:00.000Z',
  });
  const production: ProductionRecord = { kind: 'fixture', label: 'newer kinds unit test' };
  const compile = (authored: AuthoredScrollV3) =>
    compileEditorialV3({
      authored,
      publication: { assetId: 'fixture-kettle', revision: 1, language: 'en', explanationUnitId: 'fixture-kettle-unit' },
      claims: [
        claim(
          'c-heat',
          'The element of a kettle turns the electric current that passes through it into heat.',
          'src-a',
        ),
        claim('c-boil', 'Pure water boils at 100 degrees Celsius at standard sea level pressure.', 'src-b'),
        claim('c-steam', 'Many kettles switch themselves off when a bimetallic strip senses steam.', 'src-a'),
      ],
      sources: [source('src-a'), source('src-b')],
      production,
    });

  const stages = ['cold', 'heat', 'bubbles', 'boil'];
  const curveInstead = {
    id: 'kettle-steps',
    kind: 'curve',
    title: 'From cold water to a boil',
    x: { label: 'Time' },
    y: { label: 'Temperature' },
    curves: [{ id: 'warming', shape: 's-curve' }],
    items: stages.map((id, index) => ({ id, label: id, note: 'A stage of the boil.', at: index * 3 })),
    lines: [],
    reveal: 'follow',
  };
  const linksInstead = (value?: string) => ({
    id: 'kettle-steps',
    kind: 'links',
    title: 'From cold water to a boil',
    layout: 'columns',
    nodes: stages.map((id, index) => ({ id, label: id, group: index % 2 })),
    links: [0, 1, 2, 3].map((index) => ({
      id: `link-${index + 1}`,
      from: stages[index] ?? 'cold',
      to: stages[(index + 1) % 4] ?? 'cold',
      ...(value === undefined ? {} : { value }),
    })),
  });

  it('compiles into a stored document that admission accepts, picture and all', () => {
    const outcome = compile(authoredWith(curveInstead));
    if (outcome.kind !== 'compiled') throw new Error(`refused: ${JSON.stringify(outcome)}`);
    expect(outcome.document.pictures[0]?.kind).toBe('curve');
    expect(validateDocumentV3(outcome.document).kind).toBe('valid');
    const net = compile(authoredWith(linksInstead()));
    expect(net.kind === 'refused' ? net.issues : []).toEqual([]);
    expect(net.kind).toBe('compiled');
  });

  it('refuses a figure of the new picture that no passage it cites writes, as it does a chart’s', () => {
    const outcome = compile(authoredWith(linksInstead('999')));
    expect(outcome).toMatchObject({ kind: 'refused', stage: 'evidence' });
    expect(outcome.kind === 'refused' ? codes(outcome.issues) : []).toEqual([
      'authoring_number_not_in_evidence pictures.0',
    ]);
  });

  it('refuses a picture whose parts do not hang together, at the stage of the document', () => {
    const outcome = compile(
      authoredWith({
        ...curveInstead,
        items: curveInstead.items.map((item, index) => ({ ...item, ...(index === 1 ? { curve: 'missing' } : {}) })),
      }),
    );
    expect(outcome).toMatchObject({ kind: 'refused', stage: 'document' });
    expect(outcome.kind === 'refused' ? codes(outcome.issues) : []).toEqual([
      'picture_ref_unknown pictures.0.items.1.curve',
    ]);
  });
});
