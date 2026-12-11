import { describe, expect, it } from 'vitest';
import { DESCRIPTION_MAX_CHARS, describePicture } from './describe.js';
import { Picture, PictureState } from './pictures.js';

const state = (raw: object = {}): PictureState => PictureState.parse(raw);
const words = (raw: unknown, at: object = {}): string => describePicture(Picture.parse(raw), state(at));

const curve = {
  id: 'loss',
  kind: 'curve',
  title: 'Two step sizes',
  caption: 'The same direction can work badly.',
  x: { label: 'Step size' },
  y: { label: 'Loss' },
  curves: [{ id: 'main', shape: 'bowl' }],
  items: [
    { id: 'small', label: 'Too small', note: 'Each move is short.', hops: [0, 1, 2, 3, 4] },
    { id: 'big', label: 'Too large', at: 8 },
    { id: 'wide', label: 'A wide stretch', span: { from: 2, to: 6 } },
  ],
  lines: [
    { id: 'low', axis: 'x', at: 5, label: 'the low point' },
    { id: 'late', axis: 'y', at: 2, label: 'a late level', with: 'big' },
  ],
  reveal: 'all',
};

describe('describePicture of the newer kinds', () => {
  it('says a curve as a sketch of one quantity against another, and what is marked on it', () => {
    expect(words(curve, { upTo: 3 })).toBe(
      'Two step sizes. A curve of Loss against Step size, a bowl. Marked: Too small, in 5 steps; Too large; A wide stretch, a stretch. Lines: the low point; a late level. A sketch, not to scale. The same direction can work badly.',
    );
  });

  it('leaves out what `upTo` has not reached, and a line that waits for such an item', () => {
    expect(words(curve, { upTo: 1 })).toBe(
      'Two step sizes. A curve of Loss against Step size, a bowl. Marked: Too small, in 5 steps. A line: the low point. A sketch, not to scale. The same direction can work badly.',
    );
  });

  it('names what stands out first, with its note', () => {
    expect(words(curve, { upTo: 3, lit: ['small'] })).toMatch(
      /^Two step sizes\. Standing out: Too small\. Each move is short\. A curve of Loss/u,
    );
  });

  it('names several curves with their own words', () => {
    const two = {
      ...curve,
      curves: [
        { id: 'first', shape: 'hill', label: 'First time' },
        { id: 'second', shape: 'spike', label: 'Second time' },
      ],
    };
    expect(words(two, { upTo: 1 })).toContain(
      'Curves of Loss against Step size: First time, a hill; Second time, a spike.',
    );
  });

  it('says a scatter by where its groups sit, how they lean and what is marked', () => {
    const scatter = {
      id: 'stars',
      kind: 'scatter',
      title: 'Stars',
      x: { label: 'Temperature', low: 'hotter', high: 'cooler' },
      y: { label: 'Brightness', low: 'fainter', high: 'brighter' },
      groups: [
        { id: 'band', at: { x: 5, y: 5 }, extent: 'large', form: 'band', lean: 'falling', count: 26 },
        { id: 'giants', label: 'Giants', at: { x: 8, y: 9 }, extent: 'small', form: 'blob', bend: 'hill', count: 9 },
      ],
      items: [
        { id: 'main', label: 'Main sequence', group: 'band' },
        { id: 'line', label: 'A fitted line', fit: { form: 'through', group: 'band' } },
        {
          id: 'move',
          label: 'A star moves',
          path: [
            { x: 4, y: 6 },
            { x: 7, y: 8 },
          ],
        },
      ],
    };
    expect(words(scatter, { upTo: 3 })).toBe(
      'Stars. A scatter of Brightness, from fainter to brighter against Temperature, from hotter to cooler. Groups: Main sequence: a large band in the middle, falling; Giants: a small blob in the top right, bent like a hill. Marked: Main sequence; A fitted line, a line through every point over Main sequence; A star moves, one point that moves in 2 steps. A sketch, not to scale.',
    );
  });

  it('says a dated timeline by its dates and a sketch of one by its lengths', () => {
    const dated = {
      id: 'dates',
      kind: 'timeline',
      title: 'Three dates',
      axis: { label: 'When it began', from: '1400', to: '1900' },
      items: [
        { id: 'one', label: 'Early', when: '15th century', at: '1400', until: '1600' },
        { id: 'two', label: 'Middle', at: '1700' },
        { id: 'three', label: 'Late', at: '1800', until: '1900' },
      ],
    };
    expect(words(dated)).toBe(
      'Three dates. A timeline of When it began, from top to bottom. In order: Early (15th century); Middle (1700); Late (1800 to 1900). It runs from 1400 to 1900.',
    );
    const undated = {
      id: 'life',
      kind: 'timeline',
      title: 'A star’s life',
      items: [
        { id: 'young', label: 'Young', length: 'short' },
        { id: 'prime', label: 'Prime', when: 'the longest stretch', length: 'long' },
        { id: 'end', label: 'The end', length: 'moment' },
      ],
    };
    expect(words(undated, { upTo: 2 })).toBe(
      'A star’s life. A timeline of time, from top to bottom. In order: Young (short); Prime (the longest stretch, long). A sketch, not to scale.',
    );
  });

  it('says a network by the links drawn so far, with their strengths', () => {
    const links = {
      id: 'net',
      kind: 'links',
      title: 'Features and labels',
      layout: 'columns',
      directed: true,
      nodes: [
        { id: 'ring', label: 'Ringed texture', group: 0 },
        { id: 'star', label: 'Star outline', group: 0 },
        { id: 'fish', label: 'Starfish', group: 1 },
        { id: 'urchin', label: 'Sea urchin', group: 1 },
      ],
      links: [
        { id: 'weak-link', from: 'ring', to: 'urchin', weight: 'weak', label: 'weak', tone: 'warm' },
        { id: 'strong-link', from: 'star', to: 'fish', weight: 'strong', value: '0.9' },
      ],
    };
    expect(words({ ...links, links: links.links.map(({ value: _v, ...rest }) => rest) }, { upTo: 1 })).toBe(
      'Features and labels. Joined: Ringed texture, Sea urchin. Links, each from the first to the second: Ringed texture to Sea urchin (weak).',
    );
    expect(words({ ...links, nodes: links.nodes.map((node) => ({ ...node, always: true })) }, { upTo: 1 })).toContain(
      'Joined: Ringed texture, Star outline, Starfish, Sea urchin.',
    );
  });

  it('says every node of a sentence from the start', () => {
    const sentence = {
      id: 'words',
      kind: 'links',
      title: 'A sentence',
      layout: 'sentence',
      nodes: [
        { id: 'the', label: 'the' },
        { id: 'cat', label: 'cat' },
        { id: 'sat', label: 'sat' },
      ],
      links: [{ id: 'cat-sat', from: 'sat', to: 'cat', weight: 'strong' }],
    };
    expect(words(sentence, { upTo: 1 })).toBe(
      'A sentence. Joined: the, cat, sat. Links, each joining two: sat to cat (strong).',
    );
  });

  it('says the rows of a stack of slots up to the frame reached', () => {
    const stack = {
      id: 'merge',
      kind: 'slots',
      title: 'Merges',
      layout: 'stack',
      frames: [
        { id: 'one', label: 'Start', cells: [{ value: 'a' }, { value: 'a' }, { value: 'b' }, { value: 'c' }] },
        {
          id: 'two',
          label: 'Replace aa with Z',
          cells: [{ id: 'merged', value: 'Z', span: 2 }, { value: 'b' }, { value: 'c' }],
        },
      ],
    };
    expect(words(stack, { upTo: 1 })).toBe('Merges. Rows of cells, one under another, as it changes. Start: a a b c.');
    expect(words(stack)).toBe(
      'Merges. Rows of cells, one under another, as it changes. Start: a a b c. Replace aa with Z: Z b c.',
    );
  });

  it('says the frame a grid of slots shows, row by row, and calls shaded cells a sketch', () => {
    const grid = {
      id: 'scores',
      kind: 'slots',
      title: 'Scores',
      layout: 'grid',
      columns: 2,
      rowTitle: 'Queries',
      colTitle: 'Keys',
      rowLabels: ['Q1', 'Q2'],
      frames: [
        { id: 'raw', label: 'Raw scores', cells: [{ level: 4 }, { level: 0 }, { level: 2 }, { level: 1 }] },
        { id: 'soft', label: 'Weights', cells: [{ id: 'top', level: 3 }, { level: 1 }, { level: 1 }, { level: 1 }] },
      ],
    };
    expect(words(grid, { upTo: 1 })).toBe(
      'Scores. A table: Queries down, Keys across. The table shows: Raw scores. Q1: column 1 full; column 2 empty. Q2: column 1 some; column 2 a little. A sketch, not to scale.',
    );
    expect(words(grid, { upTo: 2, lit: ['top'] })).toMatch(
      /Standing out: Q1, column 1\. A table: .* The table shows: Weights\./u,
    );
    const numbers = {
      ...grid,
      frames: [
        { id: 'raw', label: 'Raw scores', cells: [{ value: '9' }, { value: '1' }, { value: '5' }, { value: '2' }] },
        { id: 'soft', label: 'Weights', cells: [{ value: '8' }, { value: '2' }, { value: '3' }, { value: '4' }] },
      ],
    };
    expect(words(numbers, { upTo: 1 })).toBe(
      'Scores. A table: Queries down, Keys across. The table shows: Raw scores. Q1: column 1 9; column 2 1. Q2: column 1 5; column 2 2.',
    );
  });

  it('says who sends what to whom, in order, with what hides it', () => {
    const exchange = {
      id: 'shake',
      kind: 'exchange',
      title: 'The handshake',
      parties: [
        { id: 'you', label: 'Your browser' },
        { id: 'spy', label: 'Attacker on the path', role: 'eavesdropper' },
        { id: 'site', label: 'Server' },
      ],
      messages: [
        { id: 'hello', from: 'you', to: 'site', label: 'Hello', both: true },
        { id: 'secret', from: 'you', to: 'site', label: 'Secret', locked: true, eye: 'blind', note: 'It is sealed.' },
        { id: 'block', from: 'site', to: 'you', label: 'Reply', stopAt: 'spy' },
      ],
    };
    expect(words(exchange, { upTo: 2 })).toBe(
      'The handshake. Between Your browser, Attacker on the path (an eavesdropper) and Server. In order: Your browser to Server: Hello (both ways); Your browser to Server: Secret (sealed, Attacker on the path cannot read it).',
    );
    expect(words(exchange, { upTo: 3 })).toContain('Server to Your browser: Reply (stopped at Attacker on the path).');
    expect(words(exchange, { upTo: 2, lit: ['secret'] })).toMatch(
      /^The handshake\. Standing out: Your browser to Server: Secret\. It is sealed\. Between/u,
    );
  });

  it('says amounts by their figures and unit, or by their sizes in a sketch', () => {
    const figures = {
      id: 'energy',
      kind: 'amounts',
      title: 'Where the energy goes',
      unit: 'TWh',
      nodes: [
        { id: 'sun', label: 'Sunlight' },
        { id: 'ground', label: 'Ground' },
      ],
      flows: [
        { id: 'in', to: 'sun', value: '340' },
        { id: 'down', from: 'sun', to: 'ground', value: '160', label: 'Absorbed' },
        { id: 'out', from: 'ground', value: '1,000' },
      ],
    };
    expect(words(figures)).toBe(
      'Where the energy goes. Amounts moving between: Sunlight, Ground. Flows: into Sunlight (340 TWh); Absorbed, Sunlight to Ground (160 TWh); out of Ground (1,000 TWh).',
    );
    const sketch = {
      ...figures,
      unit: undefined,
      flows: [
        { id: 'in', to: 'sun', size: 5 },
        { id: 'down', from: 'sun', to: 'ground', size: 2, label: 'Absorbed' },
        { id: 'out', from: 'ground', size: 1 },
      ],
    };
    expect(words(sketch, { upTo: 2 })).toBe(
      'Where the energy goes. Amounts moving between: Sunlight, Ground. Flows: into Sunlight (the largest); Absorbed, Sunlight to Ground (small). A sketch, not to scale.',
    );
  });

  it('keeps every text inside the bound, cut at a sentence', () => {
    const many = {
      id: 'long',
      kind: 'links',
      title: 'A long network',
      layout: 'columns',
      nodes: Array.from({ length: 12 }, (_, index) => ({
        id: `node-${index}`,
        label: `Node number ${index}`,
        group: index % 2,
      })),
      links: Array.from({ length: 16 }, (_, index) => ({
        id: `link-${index}`,
        from: `node-${(index * 2) % 12}`,
        to: `node-${(index * 2 + 1) % 12}`,
      })),
    };
    const text = words(many);
    expect(text.length).toBeLessThanOrEqual(DESCRIPTION_MAX_CHARS);
    expect(text.endsWith('…')).toBe(true);
  });
});
