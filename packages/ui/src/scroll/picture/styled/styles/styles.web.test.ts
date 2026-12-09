import { startPen } from '../pen';
import { PICTURE_FONT_FAMILIES, PICTURE_STYLE_IDS, type Pose } from '../types';
import { pictureStyleOf } from './index';

/**
 * Every hook of every style, run without a browser's layout (jsdom): the defs, parts of every look and kind, the ground, the
 * highlight and the person in every pose, both appearances, every accent. The browser spec (`picture-styles.spec.ts`) checks
 * what the drawings look like and whether any label is wrong; this finds a hook that throws or draws a number that is not
 * one (`NaN`, `undefined`) before a browser is needed.
 */
const NS = 'http://www.w3.org/2000/svg';
const POSES: readonly Pose[] = ['stand', 'point', 'walk', 'think', 'wave'];

describe.each(PICTURE_STYLE_IDS)('the %s style', (id) => {
  const style = pictureStyleOf(id);
  if (style === null) throw new Error(`${id} is not ported`);

  it('names bundled fonts and the strings that check they loaded', () => {
    expect(style.fonts.length).toBeGreaterThan(0);
    for (const family of style.fonts) expect(PICTURE_FONT_FAMILIES).toContain(family);
    for (const check of style.fontLoad) expect(style.fonts.some((family) => check.includes(`"${family}"`))).toBe(true);
    expect(style.accents).toContain(style.accent);
  });

  for (const dark of [false, true])
    for (const accent of style.accents)
      it(`draws parts, ground, highlight and person in every pose (${dark ? 'dark' : 'light'}, ${accent})`, () => {
        const svg = document.createElementNS(NS, 'svg');
        const k = startPen(svg, { style, dark, accent, seed: `smoke-${id}` });
        expect(k.pal.accent).toBe(accent);
        expect(k.pal.dark).toBe(dark);
        const parts = [
          k.part('solid', { d: 'M10 10L90 10L90 60L10 60Z' }),
          k.part('light', { d: 'M100 10L190 10L190 60L100 60Z', fill: 'light' }),
          k.part('warm', { d: 'M10 70L90 70L90 120L10 120Z', tone: 'warm' }),
          k.part('cool', { d: 'M100 70L190 70L190 120L100 120Z', tone: 'cool' }),
          k.part('band', { d: 'M200 10L260 10L260 60L200 60Z', fill: 'rgba(120,120,120,0.2)' }),
          k.part('colour', { d: 'M200 70L260 70L260 120L200 120Z', fill: '#336699', accFill: '#cc3300' }),
          k.part('arrow', { d: 'M10 140L150 140', kind: 'line', width: 3, head: 'M142 134L150 140L142 146' }),
          k.part('tone-line', { d: 'M10 160L150 160', kind: 'line', tone: 'warm' }),
        ];
        for (const [level, focus] of [
          [0, 0],
          [0.5, 0],
          [1, 0],
          [1, 1],
          [0.6, 0.6],
        ] as const)
          parts.forEach((part) => part.set(level, focus));
        for (const pose of POSES) {
          k.figure(300, 200, 100, pose, {});
          k.figure(300, 200, 100, pose, { tone: 'acc', facing: -1 });
        }
        const box = { x: 40, y: 200, width: 120, height: 18 };
        for (const v of [0, 0.25, 1]) k.swipe(box).set(v);
        expect(k.finish(240)).toBe(240);
        expect(k.finish(300)).toBe(300);
        expect(svg.querySelectorAll('[data-layer="ground"] [data-bg]').length).toBeGreaterThan(0);
        expect(svg.querySelectorAll('[data-figure]')).toHaveLength(POSES.length * 2);
        expect(svg.querySelectorAll('[data-part]')).toHaveLength(parts.length);
        const html = svg.outerHTML;
        expect(html).not.toMatch(/NaN|undefined|Infinity/);
        // ids stay unique (a pattern, a clip path, a gradient: one id each)
        const ids = Array.from(svg.querySelectorAll('[id]')).map((e) => e.id);
        expect(new Set(ids).size).toBe(ids.length);
      });
});

describe('the styles that add something to every part', () => {
  const NSVG = 'http://www.w3.org/2000/svg';
  const make = (id: 'cutout' | 'notebook') => {
    const style = pictureStyleOf(id);
    if (style === null) throw new Error(id);
    const svg = document.createElementNS(NSVG, 'svg');
    return { svg, k: startPen(svg, { style, dark: false, seed: 'extras' }) };
  };

  it('cut-out: a shadow of two copies under every part, the line parts with their heads, growing with focus', () => {
    const { k } = make('cutout');
    const fill = k.part('a', { d: 'M10 10L60 10L60 40L10 40Z' });
    const line = k.part('b', { d: 'M0 0L50 50', kind: 'line', head: 'M44 44L50 50L44 50' });
    fill.set(1, 0);
    const shadows = (part: typeof fill): Element[] =>
      Array.from(part.g.children).filter((e) => e.getAttribute('stroke') === '#3A2808');
    expect(shadows(fill)).toHaveLength(2);
    // two copies, and the arrow head of each, for the line
    expect(shadows(line)).toHaveLength(4);
    const [near] = shadows(fill);
    const rest = near?.getAttribute('transform');
    fill.set(1, 1);
    expect(near?.getAttribute('transform')).not.toBe(rest);
    expect(Number(near?.getAttribute('opacity'))).toBeGreaterThan(0);
    fill.set(0, 0);
    expect(Number(near?.getAttribute('opacity'))).toBe(0);
  });

  it('notebook: a second wash and a pooled edge in the ink and in the accent look of a fill part, none for a line', () => {
    const { k } = make('notebook');
    const fill = k.part('a', { d: 'M10 10L60 10L60 40L10 40Z' });
    const line = k.part('b', { d: 'M0 0L50 50', kind: 'line' });
    expect(fill.ink.querySelectorAll('path[opacity="0.55"], path[opacity="0.32"]')).toHaveLength(2);
    expect(fill.acc.querySelectorAll('path[opacity="0.55"], path[opacity="0.32"]')).toHaveLength(2);
    expect(line.g.querySelectorAll('path[opacity="0.55"]')).toHaveLength(0);
  });
});
