import { describe, expect, it } from 'vitest';
import {
  controlIssues,
  isSketch,
  lightItem,
  orderedItems,
  partIds,
  pictureDataIssues,
  pictureStateIssues,
  revealCount,
  scrubPositions,
} from './picture-rules.js';
import { Picture, PictureState, PICTURE_KINDS, STATE_KEYS, SCATTER_MAX_POINTS } from './pictures.js';
import { Control, Show } from './document.js';

/** A valid picture of each newer kind: small, but with every optional part used once, so each rule has something to break. */
const SAMPLES = {
  curve: {
    id: 'loss',
    kind: 'curve',
    title: 'Loss against step size',
    x: { label: 'Step size' },
    y: { label: 'Loss' },
    curves: [
      { id: 'main', shape: 'bowl' },
      { id: 'other', shape: 'hill', label: 'Another run', tone: 'cool' },
    ],
    items: [
      { id: 'small', label: 'Too small', note: 'Each move is short.', hops: [0, 1, 2] },
      { id: 'big', label: 'Too large', at: 8, curve: 'other' },
      { id: 'low', label: 'The low point', span: { from: 4, to: 6 } },
    ],
    lines: [{ id: 'floor', axis: 'x', at: 5, label: 'the low point', with: 'low' }],
    reveal: 'all',
  },
  scatter: {
    id: 'stars',
    kind: 'scatter',
    title: 'Stars by colour and brightness',
    x: { label: 'Temperature', low: 'hotter', high: 'cooler' },
    y: { label: 'Brightness' },
    groups: [
      { id: 'band', at: { x: 5, y: 5 }, extent: 'large', form: 'band', lean: 'falling', count: 26 },
      { id: 'giants', label: 'Giants', at: { x: 8, y: 8 }, extent: 'small', form: 'blob', count: 9, marker: 'hollow' },
    ],
    items: [
      { id: 'main', label: 'Main sequence', group: 'band' },
      { id: 'fit', label: 'A fitted line', fit: { form: 'line', group: 'band' } },
      {
        id: 'move',
        label: 'Leaves the band',
        path: [
          { x: 4, y: 6 },
          { x: 7, y: 8 },
        ],
      },
    ],
  },
  timeline: {
    id: 'path',
    kind: 'timeline',
    title: 'Three dates',
    axis: { label: 'When it began', from: '1400', to: '1900' },
    items: [
      { id: 'first', label: 'Early', when: '15th century', at: '1400', until: '1600' },
      { id: 'second', label: 'Middle', at: '1700' },
      { id: 'third', label: 'Late', at: '1800', until: '1900' },
    ],
  },
  links: {
    id: 'net',
    kind: 'links',
    title: 'Features and labels',
    layout: 'columns',
    directed: true,
    nodes: [
      { id: 'ring', label: 'Ringed texture', group: 0 },
      { id: 'star', label: 'Star outline', group: 0, always: true },
      { id: 'fish', label: 'Starfish', group: 1 },
    ],
    links: [
      { id: 'weak-link', from: 'ring', to: 'fish', weight: 'weak', label: 'weak', tone: 'warm', value: '0.2' },
      { id: 'strong-link', from: 'star', to: 'fish', weight: 'strong', note: 'A clear match.', value: '0.9' },
    ],
    groups: [{ label: 'Cues' }, { label: 'Labels' }],
  },
  slots: {
    id: 'merge',
    kind: 'slots',
    title: 'Merges',
    layout: 'stack',
    frames: [
      { id: 'one', label: 'Start', cells: [{ value: 'a' }, { value: 'a' }, { value: 'b' }, { value: 'c' }] },
      {
        id: 'two',
        label: 'Replace aa with Z',
        cells: [{ id: 'merged', value: 'Z', span: 2, tone: 'mark' }, { value: 'b' }, { value: 'c' }],
      },
    ],
  },
  exchange: {
    id: 'shake',
    kind: 'exchange',
    title: 'The handshake',
    parties: [
      { id: 'you', label: 'Your browser', icon: 'window' },
      { id: 'spy', label: 'Attacker on the path', icon: 'person', role: 'eavesdropper' },
      { id: 'site', label: 'Server', icon: 'server' },
    ],
    messages: [
      { id: 'hello', from: 'you', to: 'site', label: 'Hello', both: true },
      { id: 'secret', from: 'you', to: 'site', label: 'Secret', locked: true, eye: 'blind' },
      { id: 'back', from: 'site', to: 'spy', label: 'Reply', stopAt: undefined },
    ],
  },
  amounts: {
    id: 'energy',
    kind: 'amounts',
    title: 'Where the energy goes',
    unit: 'TWh',
    nodes: [
      { id: 'sun', label: 'Sunlight', tone: 'warm' },
      { id: 'ground', label: 'Ground' },
      { id: 'air', label: 'Air' },
    ],
    flows: [
      { id: 'in', to: 'sun', value: '340' },
      { id: 'down', from: 'sun', to: 'ground', value: '160', label: 'Absorbed' },
      { id: 'up', from: 'ground', to: 'air', value: '1,000' },
      { id: 'back', from: 'air', to: 'ground', value: '330', back: true },
    ],
  },
} as const;

type Raw = Record<string, unknown>;
const raw = (kind: keyof typeof SAMPLES): Raw => structuredClone(SAMPLES[kind]);
const picture = (value: unknown): Picture => Picture.parse(value);
const issuesOf = (value: unknown): string[] =>
  pictureDataIssues(picture(value), 'p').map((issue) => `${issue.code} ${issue.path}`);

/** `value` with the member at `path` (a dotted path of keys and indexes) replaced; `undefined` removes it. */
function changed(value: Raw, path: string, to: unknown): Raw {
  const copy = structuredClone(value);
  const keys = path.split('.');
  let at: Record<string, unknown> = copy;
  for (const key of keys.slice(0, -1)) at = at[key] as Record<string, unknown>;
  const last = keys[keys.length - 1] as string;
  if (to === undefined) delete at[last];
  else at[last] = to;
  return copy;
}

describe('the kinds', () => {
  it('lists thirteen kinds, the first six unchanged and every newer one taking upTo and lit', () => {
    expect(PICTURE_KINDS).toHaveLength(13);
    expect(PICTURE_KINDS.slice(0, 6)).toEqual(['statement', 'flow', 'cycle', 'grid', 'chart', 'plan']);
    for (const kind of PICTURE_KINDS.slice(6)) expect(STATE_KEYS[kind]).toEqual(['upTo', 'lit']);
  });
});

describe.each(Object.keys(SAMPLES) as (keyof typeof SAMPLES)[])('%s', (kind) => {
  it('accepts a valid picture, and finds nothing wrong in its data', () => {
    // The exchange sample's last message has no `stopAt` (`undefined` is dropped by the clone).
    expect(picture(raw(kind)).kind).toBe(kind);
    expect(issuesOf(raw(kind))).toEqual([]);
  });

  it('refuses an unknown member and a missing title (every object is strict)', () => {
    expect(Picture.safeParse({ ...raw(kind), colour: 'red' }).success).toBe(false);
    expect(Picture.safeParse(changed(raw(kind), 'title', undefined)).success).toBe(false);
  });

  it('has items to walk, and one count for `upTo`', () => {
    const value = picture(raw(kind));
    expect(orderedItems(value).length).toBe(revealCount(value));
    expect(revealCount(value)).toBeGreaterThan(0);
  });

  it('lists every id a phrase may name, without repeating one', () => {
    const ids = partIds(picture(raw(kind)));
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of orderedItems(picture(raw(kind)))) expect(ids).toContain(item.id);
  });

  it('takes `upTo` within its items and `lit` among its parts, and no other key', () => {
    const value = picture(raw(kind));
    const count = revealCount(value);
    const first = partIds(value)[0] as string;
    expect(pictureStateIssues(value, { upTo: count, lit: [first] }, 's')).toEqual([]);
    expect(pictureStateIssues(value, { upTo: count + 1 }, 's')).toEqual([{ code: 'show_state_invalid', path: 's' }]);
    expect(pictureStateIssues(value, { lit: ['nothing'] }, 's')).toHaveLength(1);
    expect(pictureStateIssues(value, { step: 0 }, 's')).toHaveLength(1);
    expect(pictureStateIssues(value, { region: first }, 's')).toHaveLength(1);
  });

  it('is a sketch exactly where it says so', () => {
    const sketch = {
      curve: true,
      scatter: true,
      timeline: false,
      links: false,
      slots: false,
      exchange: false,
      amounts: false,
    };
    expect(isSketch(picture(raw(kind)))).toBe(sketch[kind]);
  });
});

describe('curve', () => {
  it('walks its items, and a hop needs two steps and no more than eight', () => {
    const value = picture(raw('curve'));
    expect(orderedItems(value).map((item) => item.label)).toEqual(['Too small', 'Too large', 'The low point']);
    expect(revealCount(value)).toBe(3);
    expect(partIds(value)).toEqual(['small', 'big', 'low', 'main', 'other', 'floor']);
    expect(Picture.safeParse(changed(raw('curve'), 'items.0.hops', [3])).success).toBe(false);
    expect(Picture.safeParse(changed(raw('curve'), 'items.0.hops', [0, 1, 2, 3, 4, 5, 6, 7, 8])).success).toBe(false);
  });

  it('keeps every place to a whole step from 0 to 10, and the shapes to the named ones', () => {
    expect(Picture.safeParse(changed(raw('curve'), 'items.1.at', 11)).success).toBe(false);
    expect(Picture.safeParse(changed(raw('curve'), 'items.1.at', 4.5)).success).toBe(false);
    expect(Picture.safeParse(changed(raw('curve'), 'items.1.at', -1)).success).toBe(false);
    expect(Picture.safeParse(changed(raw('curve'), 'curves.0.shape', 'quad')).success).toBe(false);
    expect(Picture.safeParse(changed(raw('curve'), 'curves', [])).success).toBe(false);
    expect(Picture.safeParse(changed(raw('curve'), 'curves.0.pts', [[0, 1]])).success).toBe(false);
  });

  it('refuses an item with no form, with two, or whose span runs backwards', () => {
    expect(issuesOf(changed(raw('curve'), 'items.1.at', undefined))).toEqual(['picture_form_invalid p.items.1']);
    expect(issuesOf(changed(raw('curve'), 'items.1.span', { from: 1, to: 2 }))).toEqual([
      'picture_form_invalid p.items.1',
    ]);
    expect(issuesOf(changed(raw('curve'), 'items.2.span', { from: 6, to: 4 }))).toEqual([
      'picture_value_invalid p.items.2.span',
    ]);
    expect(issuesOf(changed(raw('curve'), 'items.2.span', { from: 4, to: 4 }))).toEqual([
      'picture_value_invalid p.items.2.span',
    ]);
  });

  it('refuses a curve, or an item for a line, that is not there', () => {
    expect(issuesOf(changed(raw('curve'), 'items.1.curve', 'missing'))).toEqual([
      'picture_ref_unknown p.items.1.curve',
    ]);
    expect(issuesOf(changed(raw('curve'), 'lines.0.with', 'missing'))).toEqual(['picture_ref_unknown p.lines.0.with']);
  });

  it('wants the items of a trace that follows in order from left to right, per curve', () => {
    const follow = changed(raw('curve'), 'reveal', 'follow');
    // Items on the first curve start at 0 and 4; the one on the other curve starts at 8, which does not matter to the first.
    expect(issuesOf(follow)).toEqual([]);
    const back = changed(changed(follow, 'items.0.hops', [3, 4, 5]), 'items.2.span', { from: 1, to: 2 });
    expect(issuesOf(back)).toEqual(['picture_value_invalid p.items.2']);
    // The same items in the same order are fine for a curve that is drawn whole.
    expect(
      issuesOf(changed(changed(raw('curve'), 'items.0.hops', [3, 4, 5]), 'items.2.span', { from: 1, to: 2 })),
    ).toEqual([]);
  });

  it('reads a ball that hops as a single reach for a scrub and a pick', () => {
    const value = picture(raw('curve'));
    expect(scrubPositions(value, {}, 'items')).toHaveLength(3);
    expect(scrubPositions(value, {}, 'steps').map((position) => position.state)).toEqual([
      { upTo: 1 },
      { upTo: 2 },
      { upTo: 3 },
    ]);
    expect(lightItem(value, { upTo: 1 }, 'low')).toEqual({ upTo: 3, lit: ['low'] });
  });
});

describe('scatter', () => {
  it('keeps a position to a coarse step, a count to 4 to 30, and at most four groups', () => {
    expect(Picture.safeParse(changed(raw('scatter'), 'groups.0.at.x', 11)).success).toBe(false);
    expect(Picture.safeParse(changed(raw('scatter'), 'groups.0.count', 3)).success).toBe(false);
    expect(Picture.safeParse(changed(raw('scatter'), 'groups.0.count', 31)).success).toBe(false);
    expect(Picture.safeParse(changed(raw('scatter'), 'groups.0.extent', 'huge')).success).toBe(false);
    expect(Picture.safeParse(changed(raw('scatter'), 'groups.0.lean', 'sideways')).success).toBe(false);
    const group = (id: string) => ({ id, at: { x: 1, y: 1 }, extent: 'small', form: 'blob', count: 4 });
    const five = ['a1', 'a2', 'a3', 'a4', 'a5'].map(group);
    expect(Picture.safeParse(changed(raw('scatter'), 'groups', five)).success).toBe(false);
  });

  it('wants exactly one of group, fit or path on an item', () => {
    expect(issuesOf(changed(raw('scatter'), 'items.0.group', undefined))).toEqual(['picture_form_invalid p.items.0']);
    expect(issuesOf(changed(raw('scatter'), 'items.0.path', [{ x: 1, y: 1 }]))).toEqual([
      'picture_form_invalid p.items.0',
    ]);
    expect(Picture.safeParse(changed(raw('scatter'), 'items.2.path', [])).success).toBe(false);
    expect(
      Picture.safeParse(
        changed(
          raw('scatter'),
          'items.2.path',
          Array.from({ length: 6 }, () => ({ x: 1, y: 1 })),
        ),
      ).success,
    ).toBe(false);
  });

  it('refuses a group that is not there', () => {
    expect(issuesOf(changed(raw('scatter'), 'items.0.group', 'missing'))).toEqual([
      'picture_ref_unknown p.items.0.group',
    ]);
    expect(issuesOf(changed(raw('scatter'), 'items.1.fit', { form: 'smooth', group: 'missing' }))).toEqual([
      'picture_ref_unknown p.items.1.fit.group',
    ]);
  });

  it('keeps the points of all groups together to the most it draws', () => {
    const group = (id: string, count: number) => ({ id, at: { x: 1, y: 1 }, extent: 'small', form: 'blob', count });
    const over = changed(raw('scatter'), 'groups', [group('band', 30), group('giants', 30), group('extra', 4)]);
    expect(30 + 30 + 4).toBeGreaterThan(SCATTER_MAX_POINTS);
    expect(issuesOf(over)).toEqual(['picture_value_invalid p.groups']);
    const exactly = changed(raw('scatter'), 'groups', [group('band', 30), group('giants', 30)]);
    expect(issuesOf(exactly)).toEqual([]);
  });
});

describe('timeline', () => {
  it('is dated when its axis has both ends, and then every item has a date', () => {
    expect(issuesOf(raw('timeline'))).toEqual([]);
    expect(issuesOf(changed(raw('timeline'), 'items.1.at', undefined))).toEqual(['picture_form_invalid p.items.1']);
    expect(issuesOf(changed(raw('timeline'), 'axis.to', undefined))).toContain('picture_form_invalid p.axis');
  });

  it('keeps dates inside the axis, an end after its start, and the items in time order', () => {
    expect(issuesOf(changed(raw('timeline'), 'items.0.at', '1300'))).toEqual(['picture_value_invalid p.items.0.at']);
    expect(issuesOf(changed(raw('timeline'), 'items.2.until', '1950'))).toEqual([
      'picture_value_invalid p.items.2.until',
    ]);
    expect(issuesOf(changed(raw('timeline'), 'items.0.until', '1400'))).toEqual([
      'picture_value_invalid p.items.0.until',
    ]);
    expect(issuesOf(changed(raw('timeline'), 'items.2.at', '1650'))).toEqual(['picture_value_invalid p.items.2.at']);
    expect(issuesOf(changed(raw('timeline'), 'axis.from', '1900'))).toContain('picture_value_invalid p.axis');
  });

  it('reads dates as figures: thousands commas and a minus sign, and nothing else', () => {
    const bce = {
      ...raw('timeline'),
      axis: { from: '-3,000', to: '-1,000' },
      items: [
        { id: 'one', label: 'Early', at: '-3,000' },
        { id: 'two', label: 'Late', at: '-2,500', until: '-2,000' },
      ],
    };
    expect(issuesOf(bce)).toEqual([]);
    expect(Picture.safeParse(changed(raw('timeline'), 'items.0.at', 'about 1400')).success).toBe(false);
  });

  it('is undated without an axis, with a qualitative length instead of dates, and is then a sketch', () => {
    const undated = {
      id: 'life',
      kind: 'timeline',
      title: 'A life',
      items: [
        { id: 'young', label: 'Young', length: 'short' },
        { id: 'prime', label: 'Prime', when: 'the longest stretch', length: 'long' },
        { id: 'end', label: 'The end', length: 'moment' },
      ],
    };
    expect(issuesOf(undated)).toEqual([]);
    expect(isSketch(picture(undated))).toBe(true);
    expect(issuesOf(changed(undated, 'items.0.at', '1700'))).toEqual(['picture_form_invalid p.items.0.at']);
    expect(issuesOf(changed(undated, 'items.0.until', '1700'))).toEqual(['picture_form_invalid p.items.0.until']);
    expect(issuesOf(changed(raw('timeline'), 'items.0.length', 'long'))).toEqual([
      'picture_form_invalid p.items.0.length',
    ]);
    expect(Picture.safeParse(changed(undated, 'items.0.length', 'huge')).success).toBe(false);
    expect(Picture.safeParse(changed(undated, 'items.0.when', 'a very very long time indeed')).success).toBe(false);
  });

  it('keeps two to seven items', () => {
    expect(
      Picture.safeParse(changed(raw('timeline'), 'items', [{ id: 'one', label: 'One', at: '1500' }])).success,
    ).toBe(false);
    const eight = Array.from({ length: 8 }, (_, index) => ({ id: `item-${index}`, label: 'Item', at: '1500' }));
    expect(Picture.safeParse(changed(raw('timeline'), 'items', eight)).success).toBe(false);
  });
});

describe('links', () => {
  it('walks its links and names each from its two nodes', () => {
    const value = picture(raw('links'));
    expect(orderedItems(value).map((item) => item.label)).toEqual([
      'Ringed texture to Starfish',
      'Star outline to Starfish',
    ]);
    expect(orderedItems(value)[1]?.note).toBe('A clear match.');
    expect(revealCount(value)).toBe(2);
    expect(partIds(value)).toEqual(['ring', 'star', 'fish', 'weak-link', 'strong-link']);
  });

  it('refuses a link to a node that is not there, and a link from a node to itself', () => {
    expect(issuesOf(changed(raw('links'), 'links.0.to', 'missing'))).toContain('picture_ref_unknown p.links.0.to');
    expect(issuesOf(changed(raw('links'), 'links.0.from', 'missing'))).toContain('picture_ref_unknown p.links.0.from');
    expect(issuesOf(changed(raw('links'), 'links.0.to', 'ring'))).toEqual(['picture_value_invalid p.links.0']);
  });

  it('wants a value on every link or on none', () => {
    expect(issuesOf(changed(raw('links'), 'links.1.value', undefined))).toEqual([
      'picture_form_invalid p.links.1.value',
    ]);
    const none = changed(changed(raw('links'), 'links.0.value', undefined), 'links.1.value', undefined);
    expect(issuesOf(none)).toEqual([]);
    expect(Picture.safeParse(changed(raw('links'), 'links.0.value', 'high')).success).toBe(false);
  });

  it('joins neighbouring groups or the same group in columns and rows, and any in a sentence', () => {
    const far = changed(changed(raw('links'), 'nodes.2.group', 3), 'groups', undefined);
    expect(issuesOf(far)).toEqual(['picture_value_invalid p.links.0', 'picture_value_invalid p.links.1']);
    expect(issuesOf(changed(far, 'layout', 'sentence'))).toEqual([]);
    expect(issuesOf(changed(changed(raw('links'), 'nodes.2.group', 0), 'groups', undefined))).toEqual([]);
    expect(issuesOf(changed(changed(far, 'layout', 'rows'), 'groups', undefined))).toHaveLength(2);
  });

  it('allows at most four groups, headings only for groups that exist, and none in a sentence', () => {
    expect(Picture.safeParse(changed(raw('links'), 'nodes.2.group', 4)).success).toBe(false);
    expect(
      Picture.safeParse(
        changed(
          raw('links'),
          'groups',
          [1, 2, 3, 4, 5].map((n) => ({ label: `Group ${n}` })),
        ),
      ).success,
    ).toBe(false);
    expect(issuesOf(changed(raw('links'), 'groups', [{ label: 'A' }, { label: 'B' }, { label: 'C' }]))).toEqual([
      'picture_form_invalid p.groups',
    ]);
    expect(issuesOf(changed(raw('links'), 'layout', 'sentence'))).toEqual(['picture_form_invalid p.groups']);
  });

  it('keeps two to twelve nodes and one to sixteen links', () => {
    expect(Picture.safeParse(changed(raw('links'), 'links', [])).success).toBe(false);
    expect(Picture.safeParse(changed(raw('links'), 'nodes', [{ id: 'one', label: 'One' }])).success).toBe(false);
    const many = Array.from({ length: 17 }, (_, index) => ({ id: `link-${index}`, from: 'ring', to: 'fish' }));
    expect(Picture.safeParse(changed(raw('links'), 'links', many)).success).toBe(false);
  });
});

describe('slots', () => {
  const grid = {
    id: 'scores',
    kind: 'slots',
    title: 'From scores to weights',
    layout: 'grid',
    columns: 2,
    rowTitle: 'Queries',
    colTitle: 'Keys',
    rowLabels: ['Q1', 'Q2'],
    colLabels: ['K1', 'K2'],
    frames: [
      {
        id: 'raw',
        label: 'Raw scores',
        cells: [{ id: 'top-left', level: 4 }, { level: 1 }, { level: 2 }, { id: 'last', level: 0 }],
      },
      {
        id: 'soft',
        label: 'Weights',
        cells: [{ id: 'top-left', level: 3 }, { level: 2 }, { level: 2 }, { id: 'last', level: 1 }],
      },
    ],
  };

  it('walks its frames and names every frame and cell', () => {
    const value = picture(raw('slots'));
    expect(orderedItems(value).map((item) => item.label)).toEqual(['Start', 'Replace aa with Z']);
    expect(partIds(value)).toEqual(['one', 'two', 'merged']);
    expect(revealCount(value)).toBe(2);
  });

  it('wants every frame of a stack to add up to one total of 3 to 12 columns', () => {
    expect(issuesOf(changed(raw('slots'), 'frames.1.cells.0.span', 3))).toEqual(['picture_value_invalid p.frames.1']);
    const short = changed(raw('slots'), 'frames', [
      { id: 'one', label: 'A', cells: [{ value: 'a' }, { value: 'b' }] },
      { id: 'two', label: 'B', cells: [{ value: 'c' }, { value: 'd' }] },
    ]);
    expect(issuesOf(short)).toEqual(['picture_value_invalid p.frames.0']);
    expect(Picture.safeParse(changed(raw('slots'), 'frames.1.cells.0.span', 13)).success).toBe(false);
  });

  it('refuses what only a grid has on a stack', () => {
    expect(issuesOf(changed(raw('slots'), 'columns', 3))).toEqual(['picture_form_invalid p.columns']);
    expect(issuesOf(changed(raw('slots'), 'rowTitle', 'Rows'))).toEqual(['picture_form_invalid p.rowTitle']);
    expect(issuesOf(changed(raw('slots'), 'frames.0.cells.0.level', 2))).toEqual([
      'picture_form_invalid p.frames.0.cells.0.level',
    ]);
  });

  it('keeps every id of a stack unique, among frames and cells', () => {
    const twice = changed(raw('slots'), 'frames.0.cells.0.id', 'merged');
    expect(issuesOf(twice)).toEqual(['picture_ids_duplicate p']);
    expect(issuesOf(changed(raw('slots'), 'frames.0.cells.0.id', 'two'))).toEqual(['picture_ids_duplicate p']);
  });

  it('accepts a grid whose cells hold values or shaded levels, and calls it a sketch when any is shaded', () => {
    expect(issuesOf(grid)).toEqual([]);
    expect(isSketch(picture(grid))).toBe(true);
    const words = changed(
      changed(grid, 'frames.0.cells', [{ value: '1' }, { value: '2' }, { value: '3' }, { value: '4' }]),
      'frames.1.cells',
      [{ value: '5' }, { value: '6' }, { value: '7' }, { value: '8' }],
    );
    expect(issuesOf(words)).toEqual([]);
    expect(isSketch(picture(words))).toBe(false);
  });

  it('names a grid cell once however many frames repeat it', () => {
    expect(partIds(picture(grid))).toEqual(['raw', 'soft', 'top-left', 'last']);
  });

  it('wants a grid to give columns and every frame to hold whole rows of the same size, six rows at most', () => {
    expect(issuesOf(changed(grid, 'columns', undefined))).toEqual(['picture_form_invalid p.columns']);
    expect(issuesOf(changed(grid, 'columns', 3))).toContain('picture_value_invalid p.frames.0');
    expect(issuesOf(changed(grid, 'frames.1.cells', [{ level: 1 }, { level: 1 }]))).toContain(
      'picture_value_invalid p.frames.1',
    );
    const tall = Array.from({ length: 14 }, () => ({ level: 1 }));
    expect(
      issuesOf({
        ...grid,
        rowLabels: undefined,
        colLabels: undefined,
        frames: [
          { id: 'raw', label: 'A', cells: tall },
          { id: 'soft', label: 'B', cells: tall },
        ],
      }),
    ).toContain('picture_value_invalid p.frames.0');
  });

  it('wants a label for each row and each column, or none', () => {
    expect(issuesOf(changed(grid, 'rowLabels', ['Q1']))).toEqual(['picture_value_invalid p.rowLabels']);
    expect(issuesOf(changed(grid, 'colLabels', ['K1', 'K2', 'K3']))).toEqual(['picture_value_invalid p.colLabels']);
    expect(Picture.safeParse(changed(grid, 'rowLabels', ['Query one'])).success).toBe(false);
  });

  it('refuses a span or a tone in a grid, and an id at two places', () => {
    expect(issuesOf(changed(grid, 'frames.0.cells.1.span', 2))).toEqual([
      'picture_form_invalid p.frames.0.cells.1.span',
    ]);
    expect(issuesOf(changed(grid, 'frames.0.cells.1.tone', 'warm'))).toEqual([
      'picture_form_invalid p.frames.0.cells.1.tone',
    ]);
    expect(issuesOf(changed(grid, 'frames.1.cells.1.id', 'top-left'))).toEqual([
      'picture_ids_duplicate p.frames.1.cells.1',
    ]);
  });

  it('keeps a level to 0 to 4, a value to 8 characters and two to six frames', () => {
    expect(Picture.safeParse(changed(grid, 'frames.0.cells.0.level', 5)).success).toBe(false);
    expect(Picture.safeParse(changed(grid, 'frames.0.cells.0.level', 0.5)).success).toBe(false);
    expect(Picture.safeParse(changed(raw('slots'), 'frames.0.cells.0.value', 'too long!!')).success).toBe(false);
    expect(Picture.safeParse(changed(raw('slots'), 'frames', [raw('slots').frames])).success).toBe(false);
  });

  it('lights a frame and reveals up to it', () => {
    expect(lightItem(picture(raw('slots')), {}, 'two')).toEqual({ lit: ['two'] });
    expect(lightItem(picture(raw('slots')), { upTo: 1 }, 'two')).toEqual({ upTo: 2, lit: ['two'] });
  });
});

describe('exchange', () => {
  it('walks its messages, naming each from its two parties', () => {
    const value = picture(raw('exchange'));
    expect(orderedItems(value).map((item) => item.label)).toEqual([
      'Your browser to Server: Hello',
      'Your browser to Server: Secret',
      'Server to Attacker on the path: Reply',
    ]);
    expect(partIds(value)).toEqual(['you', 'spy', 'site', 'hello', 'secret', 'back']);
  });

  it('refuses a message between parties that are not there, or from a party to itself', () => {
    expect(issuesOf(changed(raw('exchange'), 'messages.0.to', 'missing'))).toContain(
      'picture_ref_unknown p.messages.0.to',
    );
    expect(issuesOf(changed(raw('exchange'), 'messages.0.to', 'you'))).toEqual(['picture_value_invalid p.messages.0']);
  });

  it('allows one role and only for the middle of three', () => {
    expect(issuesOf(changed(raw('exchange'), 'parties.2.role', 'attacker'))).toEqual([
      'picture_form_invalid p.parties.2.role',
    ]);
    const first = changed(changed(raw('exchange'), 'parties.1.role', undefined), 'parties.0.role', 'attacker');
    expect(issuesOf(first)).toContain('picture_form_invalid p.parties.0.role');
    const two = {
      ...raw('exchange'),
      parties: [
        { id: 'you', label: 'You', role: 'attacker' },
        { id: 'site', label: 'Server' },
      ],
      messages: [{ id: 'hello', from: 'you', to: 'site', label: 'Hello' }],
    };
    expect(issuesOf(two)).toEqual(['picture_form_invalid p.parties.0.role']);
  });

  it('allows `eye` only when a party has a role', () => {
    const roleless = changed(raw('exchange'), 'parties.1.role', undefined);
    expect(issuesOf(roleless)).toEqual(['picture_form_invalid p.messages.1.eye']);
    expect(issuesOf(changed(raw('exchange'), 'messages.1.eye', 'reads'))).toEqual([]);
  });

  it('wants `stopAt` to be a party between the two ends', () => {
    expect(issuesOf(changed(raw('exchange'), 'messages.0.stopAt', 'spy'))).toEqual([]);
    expect(issuesOf(changed(raw('exchange'), 'messages.0.stopAt', 'you'))).toEqual([
      'picture_value_invalid p.messages.0.stopAt',
    ]);
    expect(issuesOf(changed(raw('exchange'), 'messages.0.stopAt', 'site'))).toEqual([
      'picture_value_invalid p.messages.0.stopAt',
    ]);
    expect(issuesOf(changed(raw('exchange'), 'messages.0.stopAt', 'missing'))).toEqual([
      'picture_ref_unknown p.messages.0.stopAt',
    ]);
    // The other way round, a message from the far end stops at the party between them as well.
    expect(
      issuesOf(
        changed(raw('exchange'), 'messages.1', { id: 'secret', from: 'site', to: 'you', label: 'Back', stopAt: 'spy' }),
      ),
    ).toEqual([]);
  });

  it('keeps two or three parties and one to six messages', () => {
    expect(Picture.safeParse(changed(raw('exchange'), 'parties', [{ id: 'you', label: 'You' }])).success).toBe(false);
    expect(Picture.safeParse(changed(raw('exchange'), 'messages', [])).success).toBe(false);
    expect(Picture.safeParse(changed(raw('exchange'), 'parties.0.icon', 'robot')).success).toBe(false);
    expect(Picture.safeParse(changed(raw('exchange'), 'parties.1.role', 'friend')).success).toBe(false);
  });
});

describe('amounts', () => {
  const sketch = {
    id: 'split',
    kind: 'amounts',
    title: 'A split',
    nodes: [
      { id: 'sun', label: 'Sun' },
      { id: 'ground', label: 'Ground' },
    ],
    flows: [
      { id: 'flow-a', to: 'sun', size: 3 },
      { id: 'flow-b', from: 'sun', to: 'ground', size: 2, label: 'Absorbed' },
      { id: 'flow-c', from: 'ground', size: 1 },
    ],
  };

  it('walks its flows, by label or from where to where', () => {
    const value = picture(raw('amounts'));
    expect(orderedItems(value).map((item) => item.label)).toEqual([
      'Into Sunlight',
      'Absorbed',
      'Ground to Air',
      'Air to Ground',
    ]);
    expect(partIds(value)).toEqual(['sun', 'ground', 'air', 'in', 'down', 'up', 'back']);
    expect(orderedItems(picture(sketch)).map((item) => item.label)).toEqual(['Into Sun', 'Absorbed', 'Out of Ground']);
  });

  it('is a sketch when its flows have sizes and no figures', () => {
    expect(issuesOf(sketch)).toEqual([]);
    expect(isSketch(picture(sketch))).toBe(true);
  });

  it('wants a flow to have a start or an end, known nodes, and never both the same', () => {
    expect(issuesOf(changed(raw('amounts'), 'flows.0.to', undefined))).toEqual(['picture_form_invalid p.flows.0']);
    expect(issuesOf(changed(raw('amounts'), 'flows.1.to', 'missing'))).toEqual(['picture_ref_unknown p.flows.1.to']);
    expect(issuesOf(changed(raw('amounts'), 'flows.1.from', 'missing'))).toEqual([
      'picture_ref_unknown p.flows.1.from',
    ]);
    expect(issuesOf(changed(raw('amounts'), 'flows.1.to', 'sun'))).toEqual(['picture_value_invalid p.flows.1']);
  });

  it('wants a value on every flow or a size on every flow, never a mixture', () => {
    expect(issuesOf(changed(raw('amounts'), 'flows.1.value', undefined))).toEqual([
      'picture_form_invalid p.flows.1.value',
    ]);
    expect(issuesOf(changed(raw('amounts'), 'flows.1.size', 2))).toEqual(['picture_form_invalid p.flows.1.size']);
    expect(issuesOf(changed(sketch, 'flows.1.size', undefined))).toEqual(['picture_form_invalid p.flows.1.size']);
    expect(issuesOf(changed(sketch, 'flows.1.value', '5'))).toEqual(
      expect.arrayContaining(['picture_form_invalid p.flows.0.value', 'picture_form_invalid p.flows.1.size']),
    );
  });

  it('allows a unit only with values, and no negative value', () => {
    expect(issuesOf(changed(sketch, 'unit', 'TWh'))).toEqual(['picture_form_invalid p.unit']);
    expect(issuesOf(changed(raw('amounts'), 'flows.1.value', '-4'))).toEqual(['picture_value_invalid p.flows.1.value']);
    expect(Picture.safeParse(changed(raw('amounts'), 'flows.1.value', 'many')).success).toBe(false);
    expect(Picture.safeParse(changed(sketch, 'flows.1.size', 6)).success).toBe(false);
    expect(Picture.safeParse(changed(sketch, 'flows.1.size', 0)).success).toBe(false);
  });

  it('allows `back` only between two nodes, and no loop among the flows that do not go back', () => {
    expect(issuesOf(changed(raw('amounts'), 'flows.3.from', undefined))).toEqual([
      'picture_form_invalid p.flows.3.back',
    ]);
    expect(issuesOf(changed(raw('amounts'), 'flows.3.back', undefined))).toEqual(['picture_form_invalid p.flows']);
    expect(isSketch(picture(raw('amounts')))).toBe(false);
  });

  it('keeps to four levels', () => {
    const level = (id: string, from: string, to: string) => ({ id, from, to, size: 2 });
    const chain = (count: number) => ({
      id: 'chain',
      kind: 'amounts',
      title: 'A chain',
      nodes: Array.from({ length: count }, (_, index) => ({ id: `node-${index}`, label: `Node ${index}` })),
      flows: Array.from({ length: count - 1 }, (_, index) =>
        level(`flow-${index}`, `node-${index}`, `node-${index + 1}`),
      ).concat([{ id: 'extra', from: 'node-0', to: 'node-1', size: 2 }]),
    });
    expect(issuesOf(chain(4))).toEqual([]);
    expect(issuesOf(chain(5))).toEqual(['picture_form_invalid p.flows']);
  });

  it('keeps two to seven nodes and two to eight flows', () => {
    expect(Picture.safeParse(changed(sketch, 'nodes', [{ id: 'sun', label: 'Sun' }])).success).toBe(false);
    expect(Picture.safeParse(changed(sketch, 'flows', [{ id: 'flow-a', to: 'sun', size: 3 }])).success).toBe(false);
  });
});

describe('a scrub and a pick on the newer kinds', () => {
  const show = Show.parse({ picture: 'fig', state: {} });
  it('fit a picture with two items to walk, and a pick one with two notes', () => {
    const control = (value: object) => Control.parse({ label: 'Move', ...value });
    const value = picture(raw('links'));
    expect(controlIssues(value, control({ kind: 'scrub', along: 'items' }), show, 'c')).toEqual([]);
    expect(controlIssues(value, control({ kind: 'pick' }), show, 'c')).toEqual([{ code: 'control_unfit', path: 'c' }]);
    const exchange = picture(changed(raw('exchange'), 'messages.0.note', 'It opens.'));
    expect(controlIssues(exchange, control({ kind: 'pick' }), show, 'c')).toHaveLength(1);
    expect(PictureState.parse({ upTo: 1 })).toEqual({ upTo: 1 });
  });
});
