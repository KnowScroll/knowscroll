import { startPen } from './pen';
import { defineStyle } from './styles/style';
import type { Part, PartExtras, PartOptions, Pen, PictureStyle } from './types';

/**
 * The pen's one hook for what a style adds to every part it draws (`PictureStyle.partExtras`): a paper cut-out's shadow, a
 * watercolour's second wash. jsdom is enough: making a part measures nothing.
 */
const NS = 'http://www.w3.org/2000/svg';

function drawn(style: PictureStyle, dark = false): { svg: SVGSVGElement; k: Pen } {
  const svg = document.createElementNS(NS, 'svg');
  const k = startPen(svg, { style, dark, seed: 'extras' });
  return { svg, k };
}

const shape: PartOptions = { d: 'M10 10L60 10L60 40L10 40Z' };

describe('a style that adds nothing to a part', () => {
  it('draws exactly what the default style draws', () => {
    const plain = defineStyle({ id: 'ink' });
    const explicit = defineStyle({ id: 'ink', partExtras: null });
    const a = drawn(plain);
    const b = drawn(explicit);
    for (const k of [a.k, b.k]) {
      k.part('a', shape).set(1, 1);
      k.part('b', { d: 'M0 0L50 50', kind: 'line', head: 'M44 44L50 50L44 50' }).set(0.4, 0);
    }
    // the ids of the two pens differ (one per svg), so compare with them taken out
    const clean = (svg: SVGSVGElement): string => svg.outerHTML.replace(/k\d+-/g, 'k-');
    expect(clean(a.svg)).toBe(clean(b.svg));
  });
});

describe('the hook of a style that adds something', () => {
  it('is called once per part, after its shapes are built, with the pen, the part and its options', () => {
    const seen: { part: Part; options: PartOptions; children: number; ink: boolean }[] = [];
    let pen: Pen | undefined;
    const style = defineStyle({
      id: 'ink',
      partExtras(k, part, options) {
        pen = k;
        seen.push({
          part,
          options,
          children: part.g.children.length,
          ink: part.g.querySelector('[data-ink]') !== null,
        });
        return null;
      },
    });
    const { k } = drawn(style);
    const a = k.part('a', shape);
    const b = k.part('b', { d: 'M0 0L40 40', kind: 'line', width: 4 });
    expect(pen).toBe(k);
    expect(seen).toHaveLength(2);
    expect(seen[0]?.part).toBe(a);
    expect(seen[0]?.options).toBe(shape);
    expect(seen[0]?.ink).toBe(true);
    expect(seen[1]?.part).toBe(b);
    expect(seen[1]?.options.width).toBe(4);
    // a fill part is its ghost, its ink group and its accent group; a line part its ghost, its ink and accent lines
    expect(seen.map((s) => s.children)).toEqual([3, 4]);
    expect(k.partById('a')).toBe(a);
  });

  it('lets the extras add shapes to the part, under its own', () => {
    const style = defineStyle({
      id: 'ink',
      partExtras(k, part) {
        const shadow = k.el('path', { d: part.d, 'data-shadow': '1' });
        part.g.insertBefore(shadow, part.g.firstChild);
        return null;
      },
    });
    const { k } = drawn(style);
    const part = k.part('a', shape);
    expect(part.g.firstElementChild?.getAttribute('data-shadow')).toBe('1');
    expect(part.g.querySelectorAll('[data-shadow]')).toHaveLength(1);
  });

  it('follows the part: set from its first look, with the level and the focus it has (focus never above the level)', () => {
    const calls: [number, number][] = [];
    const style = defineStyle({
      id: 'ink',
      partExtras: (): PartExtras => ({
        set: (level, focus) => {
          calls.push([level, focus]);
        },
      }),
    });
    const { k } = drawn(style);
    const part = k.part('a', { ...shape, level: 0.25 });
    expect(calls).toEqual([[0.25, 0]]);
    part.set(0.5, 1);
    part.set(1, 1);
    part.set(0, 1);
    expect(calls).toEqual([
      [0.25, 0],
      [0.5, 0.5],
      [1, 1],
      [0, 0],
    ]);
  });

  it('is not asked again when the part is set to where it already is', () => {
    const set = jest.fn();
    const style = defineStyle({ id: 'ink', partExtras: () => ({ set }) });
    const { k } = drawn(style);
    const part = k.part('a', shape);
    expect(set).toHaveBeenCalledTimes(1);
    part.set(0, 0);
    part.set(0.0001, 0);
    expect(set).toHaveBeenCalledTimes(1);
    part.set(0.5, 0);
    expect(set).toHaveBeenCalledTimes(2);
  });

  it('is what `follow` and `emphasise` reach too: every way a part is set tells the extras', () => {
    const calls: [number, number][] = [];
    const style = defineStyle({
      id: 'ink',
      partExtras: () => ({ set: (level, focus) => void calls.push([level, focus]) }),
    });
    const { k } = drawn(style);
    const part = k.part('a', shape);
    k.follow({ upTo: 1 }, [{ id: 'a', part }]);
    k.emphasise('a');
    expect(calls.at(-1)).toEqual([1, 1]);
    expect(calls.length).toBeGreaterThanOrEqual(2);
  });
});
