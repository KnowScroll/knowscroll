import { at, clamp, hash, rng } from '../util';
import { catmull } from '../pen';
import type { AccentId, Palette, PictureStyle, Point } from '../types';
import { mixHex, rgbaOf } from './colour';
import { defineStyle, memoPalette } from './style';

/**
 * "Field notebook" (round 6, #895). A naturalist's notebook page: faint graph paper, fine blue-black pen lines with little
 * wobble, handwriting, and watercolour washes for fills. A wash is built from see-through layers (the fill, a second wash that
 * sits a hair off the ink like a real one, a darker pooled edge and a pattern of pigment granules), never a filter, so it stays
 * cheap while the parts fade in. Pieces not reached yet are light pencil, drawn as long broken strokes. The piece the paragraph
 * is about is washed in the one bright pigment (vermilion, ultramarine or viridian). The figure is a pen-sketched fieldworker in
 * a wide hat; the highlight is a brush swash of the accent pigment behind the label. The second wash and the pooled edge are
 * the style's `partExtras`.
 */
const HAND = '"Edu SA Beginner", "Kalam", "Segoe Print", "Bradley Hand", cursive';

type NotebookAccent = 'vermilion' | 'ultramarine' | 'viridian';

interface NotebookPalette extends Palette {
  readonly halo: string;
  /** The muted pigments reached pieces are painted with (paynes grey, sepia, sage, rose madder). */
  readonly washes: readonly string[];
  readonly washA: number;
  readonly grid2: string;
  readonly gran1: string;
  readonly gran2: string;
  readonly accDeep: string;
}

type Scheme = Omit<
  NotebookPalette,
  'dark' | 'accent' | 'acc' | 'accText' | 'accLine' | 'onAcc' | 'accSee' | 'swipe' | 'accDeep'
>;

const LIGHT: Scheme = {
  paper: '#F8F4E4',
  ink: '#1F2740',
  ink2: '#38425E',
  faint: '#586079',
  pencil: '#A5A9B5',
  dot: '#CFE0DA',
  well: '#EFEBD8',
  rule: '#D6D2BB',
  onInk: '#1F2740',
  warm: '#A3400F',
  cool: '#1E56A3',
  warmSee: 'rgba(214,106,40,0.36)',
  coolSee: 'rgba(60,120,200,0.34)',
  washes: ['#7B8CA3', '#B08B62', '#869E7C', '#B48C94'],
  washA: 0.44,
  grid2: '#BBD2CB',
  gran1: 'rgba(255,255,255,0.17)',
  gran2: 'rgba(40,50,90,0.06)',
  halo: '#F8F4E4',
};

const DARK: Scheme = {
  paper: '#151A23',
  ink: '#DDE5F3',
  ink2: '#BAC5D9',
  faint: '#A2A8B4',
  pencil: '#5B6577',
  dot: '#212A38',
  well: '#1D2430',
  rule: '#2E384A',
  onInk: '#F2F6FF',
  warm: '#F4A06A',
  cool: '#93B8EE',
  warmSee: 'rgba(244,160,106,0.34)',
  coolSee: 'rgba(130,175,240,0.34)',
  washes: ['#8FB0D6', '#D4A878', '#9CCBA6', '#D79DAA'],
  washA: 0.4,
  grid2: '#2D394B',
  gran1: 'rgba(255,255,255,0.08)',
  gran2: 'rgba(0,0,0,0.06)',
  halo: '#151A23',
};

type AccentColours = Pick<NotebookPalette, 'acc' | 'accText' | 'accLine' | 'onAcc'>;

const ACC: Record<NotebookAccent, Record<'light' | 'dark', AccentColours>> = {
  vermilion: {
    light: { acc: '#D9432A', accText: '#9A2610', accLine: '#B3321B', onAcc: '#1F2740' },
    dark: { acc: '#FF6B4A', accText: '#FFAA94', accLine: '#FF7A5C', onAcc: '#FFF4EE' },
  },
  ultramarine: {
    light: { acc: '#2C4FB0', accText: '#1F3A8F', accLine: '#2C4FB0', onAcc: '#1F2740' },
    dark: { acc: '#6D8CFF', accText: '#B3C2FF', accLine: '#8CA5FF', onAcc: '#F4F6FF' },
  },
  viridian: {
    light: { acc: '#12806A', accText: '#0A5E4C', accLine: '#12806A', onAcc: '#1F2740' },
    dark: { acc: '#3FD0A8', accText: '#8EEBCE', accLine: '#4FDDB4', onAcc: '#F0FFF9' },
  },
};

const palette = memoPalette((dark: boolean, accent: AccentId): NotebookPalette => {
  const a: NotebookAccent = accent === 'ultramarine' || accent === 'viridian' ? accent : 'vermilion';
  const colours = ACC[a][dark ? 'dark' : 'light'];
  return {
    dark,
    accent: a,
    ...(dark ? DARK : LIGHT),
    ...colours,
    accSee: rgbaOf(colours.acc, dark ? 0.44 : 0.52),
    swipe: rgbaOf(colours.acc, dark ? 0.3 : 0.17),
    accDeep: mixHex(colours.acc, dark ? '#FFFFFF' : '#000000', dark ? 0.25 : 0.45),
  };
});

export const notebook: PictureStyle = defineStyle({
  id: 'notebook',
  name: 'Field notebook',
  short: 'Notebook',
  blurb:
    "A naturalist's notebook: graph paper, fine blue-black pen, handwriting, watercolour washes that sit a hair off the line, light pencil for what is still to come, one bright pigment for the piece the paragraph is about, a brush swash behind the label.",
  suits: ['body', 'earth', 'space', 'history', 'everyday'],
  font: { hand: HAND, serif: HAND },
  fonts: ['Edu SA Beginner'],
  fontLoad: ['500 16px "Edu SA Beginner"', '700 16px "Edu SA Beginner"'],
  type: { weight: 500, italic: true },
  wobble: 0.75,
  accent: 'vermilion',
  accents: ['vermilion', 'ultramarine', 'viridian'],
  palette,
  halo: 3.6,
  defs(k, defs) {
    const pal = palette(k.pal.dark, k.pal.accent);
    const r = rng('notebook-gran');
    // Pigment granulation: blotches lighter and darker than the wash, in a tile that repeats.
    const tile = (name: string, size: number, n: number, c1: string, c2: string): void => {
      const p = k.el('pattern', { id: k.id(name), width: size, height: size, patternUnits: 'userSpaceOnUse' }, defs);
      for (let i = 0; i < n; i += 1) {
        const rad = 0.8 + r() * (i % 6 === 0 ? 3.6 : 2);
        const x = r() * size;
        const y = r() * size;
        const cx = i % 3 ? c1 : c2;
        for (const [dx, dy] of [
          [0, 0],
          [size, 0],
          [-size, 0],
          [0, size],
          [0, -size],
        ] as const) {
          const X = x + dx;
          const Y = y + dy;
          if (X > -rad && X < size + rad && Y > -rad && Y < size + rad)
            k.el(
              'ellipse',
              {
                cx: X.toFixed(1),
                cy: Y.toFixed(1),
                rx: rad.toFixed(1),
                ry: (rad * (0.55 + r() * 0.5)).toFixed(1),
                fill: cx,
                transform: `rotate(${Math.round(r() * 180)} ${X.toFixed(1)} ${Y.toFixed(1)})`,
              },
              p,
            );
        }
      }
    };
    tile('gran', 70, 70, pal.gran1, pal.gran2);
    tile(
      'granA',
      70,
      70,
      pal.dark ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.2)',
      pal.dark ? 'rgba(0,0,0,0.07)' : rgbaOf(pal.accDeep, 0.1),
    );
    // Graph paper: a faint grid, a stronger line every fifth square.
    const g = k.el('pattern', { id: k.id('grid'), width: 60, height: 60, patternUnits: 'userSpaceOnUse' }, defs);
    for (let i = 0; i < 5; i += 1) {
      const v = i * 12;
      const major = i === 0;
      k.el(
        'path',
        {
          d: `M${v} 0V60M0 ${v}H60`,
          stroke: major ? pal.grid2 : pal.dot,
          'stroke-width': major ? 0.9 : 0.6,
          fill: 'none',
        },
        g,
      );
    }
    const f = k.el(
      'filter',
      { id: k.id('tooth'), x: 0, y: 0, width: 1, height: 1, 'color-interpolation-filters': 'sRGB' },
      defs,
    );
    k.el('feTurbulence', { type: 'fractalNoise', baseFrequency: '0.9', numOctaves: 2, seed: 11, result: 'n' }, f);
    k.el(
      'feColorMatrix',
      {
        in: 'n',
        type: 'matrix',
        values: pal.dark
          ? '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.5 -0.2'
          : '0 0 0 0 0.45  0 0 0 0 0.38  0 0 0 0 0.2  0 0 0 0.6 -0.25',
      },
      f,
    );
    const vg = k.el('radialGradient', { id: k.id('vig'), cx: 0.5, cy: 0.45, r: 0.8 }, defs);
    k.el('stop', { offset: 0.6, 'stop-color': pal.dark ? '#000' : '#8A6A20', 'stop-opacity': 0 }, vg);
    k.el(
      'stop',
      { offset: 1, 'stop-color': pal.dark ? '#000' : '#8A6A20', 'stop-opacity': pal.dark ? 0.35 : 0.13 },
      vg,
    );
  },
  // Washes get a second layer a hair off the line and a pooled edge, under the part's own fill.
  partExtras(k, part) {
    if (part.kind === 'line') return null;
    const L = part.look;
    const rnd = k.penFor(`wash${part.id}`).rnd;
    const dx = (rnd() - 0.5) * 3.2;
    const dy = (rnd() - 0.5) * 3.2;
    const lay = (parent: Element, fill: string, pool: string): void => {
      const under = k.el('path', {
        d: part.d,
        fill,
        stroke: 'none',
        transform: `translate(${dx.toFixed(1)} ${dy.toFixed(1)})`,
        opacity: 0.55,
      });
      const edge = k.el('path', {
        d: part.d,
        fill: 'none',
        stroke: pool,
        'stroke-width': 3,
        'stroke-linejoin': 'round',
        opacity: 0.32,
      });
      parent.insertBefore(edge, parent.firstChild);
      parent.insertBefore(under, parent.firstChild);
    };
    lay(part.ink, L.fill, L.fill);
    lay(part.acc, L.accFill, L.accFill);
    return null;
  },
  part(pal, o, c) {
    const p = palette(pal.dark, pal.accent);
    const wash = at(p.washes, hash(String(c.id)) % p.washes.length);
    const ghost = { stroke: pal.pencil, width: c.line ? 1.4 : 1.3, dash: '11 3', opacity: 1 };
    if (c.line)
      return {
        ghost,
        stroke: c.tone ? pal[c.tone] : pal.ink,
        width: Math.max(1.6, Math.min(2.6, c.w * 0.62)),
        accStroke: pal.accLine,
        accWidth: Math.max(2, Math.min(3.1, c.w * 0.62 + 0.5)),
        glow: pal.swipe,
        double: 0,
      };
    const explicit = o.fill !== undefined && o.fill !== 'light';
    const band = explicit && /^rgba/.test(o.fill ?? '');
    let fill: string;
    if (c.tone) fill = pal[`${c.tone}See`];
    else if (band) fill = rgbaOf(wash, p.washA * 0.7);
    else if (c.light) fill = pal.well;
    else if (explicit) fill = o.fill ?? pal.well;
    else fill = rgbaOf(wash, p.washA);
    const sheet = !c.tone && !band && (c.light || explicit);
    return {
      ghost,
      fill,
      stroke: pal.ink,
      width: 1.5,
      hatch: sheet ? null : `url(#${c.k.id('gran')})`,
      accFill: o.accFill ?? (c.light ? rgbaOf(pal.acc, 0.2) : pal.accSee),
      accStroke: p.accDeep,
      accWidth: 1.6,
      accHatch: c.light || o.accFill ? null : `url(#${c.k.id('granA')})`,
    };
  },
  // A brush swash of the accent pigment behind the label, painted left to right: two overlapping see-through strokes, so the
  // middle is a little darker, and a faint pooled edge along the bottom.
  swipe(k, box, o) {
    const pal = palette(k.pal.dark, k.pal.accent);
    const r = k.penFor(`swash${box.x.toFixed(0)}:${box.y.toFixed(0)}`).rnd;
    const x0 = Math.max(2, box.x - 7);
    const x1 = Math.min(358, box.x + box.width + 9);
    const y0 = box.y + box.height * 0.1;
    const y1 = box.y + box.height * 1.0;
    const w = x1 - x0;
    const h = y1 - y0;
    const blob = (ya: number, yb: number, xa: number, xb: number, lump: number): string => {
      const n = Math.max(5, Math.round((xb - xa) / 26));
      const top: Point[] = [];
      const bot: Point[] = [];
      const mid = (ya + yb) / 2;
      for (let i = 1; i < n; i += 1) {
        const x = xa + ((xb - xa) * i) / n;
        top.push([x, ya + (r() - 0.5) * lump * 2]);
        bot.push([x, yb + (r() - 0.5) * lump * 2]);
      }
      // tapered brush ends: the first and last points sit on the middle line, a little outside the box
      const pts: Point[] = [
        [xa - 3, mid + (r() - 0.5) * lump * 2],
        ...top,
        [xb + 4, mid + (r() - 0.5) * lump * 2],
        ...bot.reverse(),
      ];
      return catmull(pts, true);
    };
    // (the prototype named the clip path with a number from this generator: it is still drawn, so the blobs below keep their shapes)
    r();
    const cid = k.clipId();
    const cp = k.el('clipPath', { id: cid }, k.defs);
    const cr = k.el('rect', { x: x0 - 6, y: y0 - 8, width: 0, height: h + 18 }, cp);
    const g = k.el('g', { 'clip-path': `url(#${cid})`, 'data-swipe': '1' }, k.layer(o.layer ?? 'back'));
    const col = o.color ?? pal.acc;
    const a1 = pal.dark ? 0.24 : 0.15;
    const a2 = pal.dark ? 0.17 : 0.12;
    k.el('path', { d: blob(y0 + h * 0.05, y1 - h * 0.02, x0, x1, h * 0.08), fill: col, opacity: a1 / 0.9 }, g);
    k.el(
      'path',
      { d: blob(y0 + h * 0.22, y1 - h * 0.14, x0 + w * 0.06, x1 - w * 0.03, h * 0.07), fill: col, opacity: a2 / 0.9 },
      g,
    );
    k.el(
      'path',
      {
        d: `M${(x0 + 4).toFixed(1)} ${(y1 - h * 0.02).toFixed(1)}Q${((x0 + x1) / 2).toFixed(1)} ${(y1 + 1 + r() * 1.5).toFixed(1)} ${(x1 - 3).toFixed(1)} ${(y1 - h * 0.03).toFixed(1)}`,
        fill: 'none',
        stroke: col,
        'stroke-width': 1.3,
        'stroke-linecap': 'round',
        opacity: pal.dark ? 0.35 : 0.3,
      },
      g,
    );
    let last = -1;
    return {
      el: g,
      set(value) {
        const v = clamp(value);
        if (Math.abs(v - last) < 1e-3) return;
        last = v;
        cr.setAttribute('width', ((w + 12) * v).toFixed(1));
      },
    };
  },
  // A small pen-sketched fieldworker in a wide-brimmed hat, a coat washed with colour, line arms and legs.
  figure(k, x, feetY, h, pose, o) {
    const pal = palette(k.pal.dark, k.pal.accent);
    const g = k.el('g', { 'data-figure': pose }, k.layer(o.layer ?? 'shapes'));
    const f = o.facing === -1 ? -1 : 1;
    const acc = o.tone === 'acc';
    const X = (dx: number): number => x + dx * f * h;
    const Y = (dy: number): number => feetY - dy * h;
    const p = k.penFor(`field${x.toFixed(0)}`);
    const sw = Math.max(1.5, h * 0.022).toFixed(1);
    const ink = {
      fill: 'none',
      stroke: pal.ink,
      'stroke-width': sw,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    };
    const washCol = acc ? pal.acc : (pal.washes[1] ?? pal.ink);
    const washA = acc ? 0.55 : 0.5;
    // wash first, a hair off the line
    const coat: Point[] = [
      [X(-0.11), Y(0.73)],
      [X(0.11), Y(0.73)],
      [X(0.14), Y(0.36)],
      [X(-0.14), Y(0.36)],
    ];
    const hat: Point[] = [
      [X(-0.17), Y(0.955)],
      [X(-0.085), Y(1.0)],
      [X(0.09), Y(1.0)],
      [X(0.17), Y(0.955)],
    ];
    k.el(
      'path',
      {
        d: p.poly(coat, true, 0.4),
        fill: rgbaOf(washCol, washA),
        transform: `translate(${(h * 0.012).toFixed(1)} ${(-h * 0.008).toFixed(1)})`,
      },
      g,
    );
    k.el(
      'path',
      {
        d: p.poly(hat, true, 0.3),
        fill: rgbaOf(pal.washes[0] ?? pal.ink, 0.5),
        transform: `translate(${(h * 0.01).toFixed(1)} ${(h * 0.006).toFixed(1)})`,
      },
      g,
    );
    k.el(
      'path',
      { d: p.circle(X(0.01), Y(0.865), h * 0.092, 0.4), fill: pal.paper, stroke: pal.ink, 'stroke-width': sw },
      g,
    );
    k.el('path', { d: p.poly(coat, true, 0.4), ...ink }, g);
    const ln = (pts: readonly Point[]): void => {
      k.el('path', { d: p.curve(pts, 0.3), ...ink }, g);
    };
    // hat: brim and crown
    ln([
      [X(-0.17), Y(0.945)],
      [X(0), Y(0.965)],
      [X(0.17), Y(0.945)],
    ]);
    ln([
      [X(-0.085), Y(0.955)],
      [X(-0.075), Y(1.0)],
      [X(0.04), Y(1.01)],
      [X(0.085), Y(0.955)],
    ]);
    const legs: readonly (readonly Point[])[] =
      pose === 'walk'
        ? [
            [
              [X(-0.06), Y(0.36)],
              [X(-0.12), Y(0.18)],
              [X(-0.2), Y(0.01)],
            ],
            [
              [X(0.06), Y(0.36)],
              [X(0.1), Y(0.18)],
              [X(0.19), Y(0.01)],
            ],
          ]
        : [
            [
              [X(-0.06), Y(0.36)],
              [X(-0.065), Y(0.18)],
              [X(-0.075), Y(0.01)],
            ],
            [
              [X(0.06), Y(0.36)],
              [X(0.065), Y(0.18)],
              [X(0.075), Y(0.01)],
            ],
          ];
    legs.forEach(ln);
    const sh = (s: number): Point => [X(0.11 * s), Y(0.71)];
    const back: Point[] =
      pose === 'walk'
        ? [sh(-1), [X(-0.19), Y(0.6)], [X(-0.23), Y(0.5)]]
        : [sh(-1), [X(-0.16), Y(0.58)], [X(-0.18), Y(0.46)]];
    let front: Point[];
    if (pose === 'point') front = [sh(1), [X(0.26), Y(0.73)], [X(0.4), Y(0.76)]];
    else if (pose === 'wave') front = [sh(1), [X(0.2), Y(0.84)], [X(0.22), Y(0.99)]];
    else if (pose === 'think') front = [sh(1), [X(0.17), Y(0.6)], [X(0.06), Y(0.78)]];
    else if (pose === 'walk') front = [sh(1), [X(0.19), Y(0.6)], [X(0.25), Y(0.5)]];
    else front = [sh(1), [X(0.16), Y(0.58)], [X(0.18), Y(0.46)]];
    ln(back);
    ln(front);
    if (h >= 60) {
      const e = Math.max(0.8, h * 0.011).toFixed(1);
      [-0.03, 0.045].forEach((dx) =>
        k.el('circle', { cx: X(dx).toFixed(1), cy: Y(0.875).toFixed(1), r: e, fill: pal.ink }, g),
      );
    }
    return g;
  },
  // Graph paper on a slightly toothy page that darkens a little at the edges. Static, so the filter is fine here.
  ground(k, H, g) {
    const pal = palette(k.pal.dark, k.pal.accent);
    k.el('rect', { x: 0, y: 0, width: 360, height: H, fill: pal.paper, 'data-bg': '1' }, g);
    k.el(
      'rect',
      {
        x: 0,
        y: 0,
        width: 360,
        height: H,
        fill: 'transparent',
        filter: `url(#${k.id('tooth')})`,
        opacity: pal.dark ? 0.05 : 0.09,
        'data-bg': '1',
      },
      g,
    );
    k.el('rect', { x: 0, y: 0, width: 360, height: H, fill: `url(#${k.id('grid')})`, 'data-bg': '1' }, g);
    k.el('rect', { x: 0, y: 0, width: 360, height: H, fill: `url(#${k.id('vig')})`, 'data-bg': '1' }, g);
  },
});
