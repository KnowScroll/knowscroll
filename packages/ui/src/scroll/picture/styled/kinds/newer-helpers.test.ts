import type { Picture } from '@knowscroll/scroll-model';
import { amountLevels, flowUnits } from './amounts';
import { partyColumns } from './exchange';
import { linkWidths } from './links';
import { levelFraction, spanOfCells, stackSpans } from './slots';

type Flow = Extract<Picture, { kind: 'amounts' }>['flows'][number];
type Link = Extract<Picture, { kind: 'links' }>['links'][number];

const link = (id: string, extra: Partial<Link> = {}): Link => ({ id, from: 'aa', to: 'bb', ...extra });
const flow = (id: string, extra: Partial<Flow> = {}): Flow => ({ id, ...extra });

describe('links: how wide a link is drawn', () => {
  it('follows the figures when every link has one: the largest is the widest, in proportion', () => {
    const widths = linkWidths([link('x', { value: '0.9' }), link('y', { value: '0.45' }), link('z', { value: '0' })]);
    expect(widths[0]).toBeCloseTo(1.8 + 3.6, 5);
    expect(widths[1]).toBeCloseTo(1.8 + 1.8, 5);
    expect(widths[2]).toBeCloseTo(1.8, 5);
  });

  it('reads figures as the passage writes them, with thousands commas and a sign', () => {
    const widths = linkWidths([link('x', { value: '1,000' }), link('y', { value: '-500' })]);
    expect(widths[0]).toBeCloseTo(5.4, 5);
    expect(widths[1]).toBeCloseTo(3.6, 5);
  });

  it('uses the weight when the text says how strong and one plain width when it does not', () => {
    expect(
      linkWidths([
        link('a', { weight: 'strong' }),
        link('b', { weight: 'medium' }),
        link('c', { weight: 'weak' }),
        link('d'),
      ]),
    ).toEqual([5.2, 3.4, 1.9, 3.2]);
  });
});

describe('slots: the spans of a stack and the level of a grid cell', () => {
  it('lays each cell of a row from the column the cells before it end at', () => {
    expect(stackSpans([{ value: 'Z', span: 2 }, { value: 'a' }, { value: 'b' }, { value: 'X', span: 3 }])).toEqual([
      { col: 0, span: 2 },
      { col: 2, span: 1 },
      { col: 3, span: 1 },
      { col: 4, span: 3 },
    ]);
    expect(spanOfCells([{ span: 2 }, {}, { span: 4 }])).toBe(7);
  });

  it('makes a merged cell start under the first cell it swallowed', () => {
    const row = stackSpans([{ value: 'a' }, { value: 'a' }, { value: 'a' }, { value: 'b' }]);
    const merged = stackSpans([{ value: 'Z', span: 2 }, { value: 'a' }, { value: 'b' }]);
    expect(merged[0]?.col).toBe(row[0]?.col);
    expect(merged[1]?.col).toBe(row[2]?.col);
    expect(merged[2]?.col).toBe(row[3]?.col);
  });

  it('maps the qualitative level 0 to 4 onto 0 to 1 and treats a missing cell or level as empty', () => {
    expect([0, 1, 2, 3, 4].map((level) => levelFraction({ level }))).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(levelFraction({})).toBe(0);
    expect(levelFraction(undefined)).toBe(0);
  });
});

describe('exchange: where the lanes stand', () => {
  it('puts two parties near the sides and three with one in the middle, every one inside the plate', () => {
    expect(partyColumns(2)).toEqual([66, 294]);
    expect(partyColumns(3)).toEqual([54, 180, 306]);
  });
});

describe('amounts: the size of a band and the level of a node', () => {
  it('takes a band as wide as its figure when every flow has one, else as its size (2 when none says)', () => {
    expect(flowUnits([flow('a', { value: '340' }), flow('b', { value: '1,000' })])).toEqual([340, 1000]);
    expect(flowUnits([flow('a', { size: 4 }), flow('b', { size: 1 }), flow('c')])).toEqual([4, 1, 2]);
  });

  it('puts a node one level below the lowest node that feeds it, and never counts a flow sent back', () => {
    const nodes = [{ id: 'sun' }, { id: 'air' }, { id: 'gas' }, { id: 'ground' }];
    const { level, count } = amountLevels(nodes, [
      { from: 'sun', to: 'air', back: false },
      { from: 'sun', to: 'ground', back: false },
      { from: 'ground', to: 'gas', back: false },
      { from: 'air', to: 'gas', back: false },
      { from: 'gas', to: 'ground', back: true },
    ]);
    expect(Object.fromEntries(level)).toEqual({ sun: 0, air: 1, ground: 1, gas: 2 });
    expect(count).toBe(3);
  });

  it('keeps to four levels however long the chain', () => {
    const nodes = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }));
    const chain = nodes.slice(1).map((n, i) => ({ from: nodes[i]?.id ?? '', to: n.id, back: false }));
    const { level, count } = amountLevels(nodes, chain);
    expect(count).toBe(4);
    expect(Math.max(...level.values())).toBe(3);
  });
});
