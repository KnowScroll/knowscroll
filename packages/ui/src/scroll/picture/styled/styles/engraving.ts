import { at, clamp, f1 } from '../util';
import type { Palette, PictureStyle, Point } from '../types';
import { defineStyle, memoPalette } from './style';

/**
 * "Engraving plate" (round 6, #895). An old science-textbook plate: sepia-black ink on cream paper inside a thin plate border,
 * thin confident outlines, shapes cut with fine hatching (parallel or crossed) instead of flat fill, old-style serif lettering,
 * one rubricated accent in vermilion. What is not reached yet is only a faint dotted outline. The highlight is a red printer's
 * rule drawn under the label. Dark mode is a deep sepia ground printed in cream ink.
 */
const SERIF = '"Old Standard TT", "Libre Caslon Text", Georgia, "Times New Roman", serif';

interface EngravingPalette extends Palette {
  readonly mass: string;
  readonly massLine: string;
  readonly massLight: string;
  readonly massA: string;
  readonly massALine: string;
  readonly vig: string;
  readonly fox: string;
}

const PAL: Record<'light' | 'dark', Omit<EngravingPalette, 'dark' | 'accent'>> = {
  light: {
    paper: '#F3E9CE',
    ink: '#2A2016',
    ink2: '#4A3B2B',
    faint: '#6A563F',
    pencil: '#85704F',
    dot: '#E6DAB8',
    well: '#EADEBC',
    rule: '#D2C5A2',
    onInk: '#F6EDD3',
    warm: '#7A3E12',
    warmSee: 'rgba(122,62,18,0.14)',
    cool: '#355262',
    coolSee: 'rgba(53,82,98,0.14)',
    acc: '#C42F12',
    accText: '#B22A0F',
    accLine: '#C42F12',
    onAcc: '#FBF3DD',
    swipe: '#C42F12',
    accSee: 'rgba(196,47,18,0.15)',
    mass: '#64503A',
    massLine: '#2A2016',
    massLight: '#F3E9CE',
    massA: '#C42F12',
    massALine: '#6E1608',
    vig: 'rgba(120,88,40,0.14)',
    fox: 'rgba(130,90,40,0.16)',
  },
  dark: {
    paper: '#211810',
    ink: '#EADCB8',
    ink2: '#CDBE98',
    faint: '#B2A27C',
    pencil: '#8D7E5E',
    dot: '#2D2217',
    well: '#2D2218',
    rule: '#3E3022',
    onInk: '#1C140D',
    warm: '#E39A5E',
    warmSee: 'rgba(227,154,94,0.18)',
    cool: '#8FB2C4',
    coolSee: 'rgba(143,178,196,0.18)',
    acc: '#FF6A47',
    accText: '#FF8466',
    accLine: '#FF6A47',
    onAcc: '#1C140D',
    swipe: '#FF6A47',
    accSee: 'rgba(255,106,71,0.18)',
    mass: '#CFBF98',
    massLine: '#2A1F14',
    massLight: '#F3E6C4',
    massA: '#FF6A47',
    massALine: '#7E1D0A',
    vig: 'rgba(0,0,0,0.35)',
    fox: 'rgba(200,160,90,0.10)',
  },
};

const palette = memoPalette((dark): EngravingPalette => ({ dark, accent: 'rubric', ...PAL[dark ? 'dark' : 'light'] }));

type Tri = readonly [Point, Point, Point];

export const engraving: PictureStyle = defineStyle({
  id: 'engraving',
  name: 'Engraving plate',
  short: 'Engraving',
  blurb:
    'An old science-textbook plate: sepia-black ink on cream paper in a thin plate border, shapes cut with fine hatching, old-style serif words, one vermilion rubric for what the paragraph is about, faint dotted outlines for what is still to come.',
  suits: ['history', 'body', 'earth', 'space', 'ideas'],
  font: { hand: SERIF, serif: SERIF },
  fonts: ['Old Standard TT'],
  fontLoad: ['400 16px "Old Standard TT"', '700 16px "Old Standard TT"'],
  type: { upper: false, spacing: 0.005, weight: 400, italic: false },
  wobble: 0,
  accent: 'rubric',
  accents: ['rubric'],
  palette,
  halo: 3.2,
  defs(k, defs) {
    const pal = palette(k.pal.dark, k.pal.accent);
    const pat = (
      name: string,
      w: number,
      rot: number,
      lines: readonly (readonly [number, number, string, number])[],
    ): void => {
      const p = k.el(
        'pattern',
        { id: k.id(name), width: w, height: w, patternUnits: 'userSpaceOnUse', patternTransform: `rotate(${rot})` },
        defs,
      );
      lines.forEach(([y, sw, col, op]) =>
        k.el('path', { d: `M0 ${y}H${w}`, stroke: col, 'stroke-width': sw, opacity: op }, p),
      );
    };
    // Dark masses: a mid tone cut with a dark line one way and a light line the other, so they read as engraved, not flat.
    const mass = (name: string, dk: string, lt: string): void => {
      const p = k.el('pattern', { id: k.id(name), width: 24, height: 24, patternUnits: 'userSpaceOnUse' }, defs);
      const a = k.el('g', { transform: 'rotate(45 12 12)' }, p);
      const b = k.el('g', { transform: 'rotate(-45 12 12)' }, p);
      for (let y = 1.5; y < 24; y += 3)
        k.el('path', { d: `M-8 ${y}H32`, stroke: dk, 'stroke-width': 0.9, opacity: 0.8 }, a);
      for (let y = 2.5; y < 24; y += 4.5)
        k.el('path', { d: `M-8 ${y}H32`, stroke: lt, 'stroke-width': 0.6, opacity: 0.4 }, b);
    };
    mass('mass', pal.massLine, pal.massLight);
    mass('massA', pal.massALine, pal.massLight);
    pat('hatch', 3.4, -45, [[1.2, 0.7, pal.ink, 0.75]]);
    pat('cross', 3.6, 45, [[1, 0.6, pal.warm, 0.7]]);
    pat('flat', 3.6, 0, [[1, 0.6, pal.cool, 0.7]]);
  },
  part(pal, o, c, base) {
    const k = c.k;
    const p = palette(pal.dark, pal.accent);
    const solid = !c.line && !c.light && !c.tone && !(o.fill && o.fill !== 'light');
    // faint dotted outline; small shapes get a thin faint ring instead, so a cluster does not turn into speckle
    let small = false;
    const probe = k.el('path', { d: o.d }, k.defs);
    try {
      const b = probe.getBBox();
      small = !c.line && (Math.max(b.width, b.height) < 22 || (o.d.match(/M/g) ?? []).length > 2);
    } catch {
      /* no measure: keep the default */
    } finally {
      probe.remove();
    }
    const dots = {
      stroke: pal.pencil,
      width: small ? 1.3 : c.line ? 1.9 : 1.7,
      dash: small ? null : '0.1 4.2',
      opacity: 1,
    };
    if (c.line)
      return {
        ghost: dots,
        stroke: pal.ink,
        width: Math.max(1.8, c.w * 0.62),
        accStroke: pal.acc,
        accWidth: Math.max(2.4, c.w * 0.62 + 0.8),
        glow: null,
        double: 0,
      };
    const massy = solid;
    const explicit = !c.light && !c.tone && !solid;
    return {
      ghost: dots,
      reveal: 'draw',
      fill: massy ? p.mass : c.light ? pal.well : base.fill,
      hatch: massy
        ? `url(#${k.id('mass')})`
        : c.tone === 'warm'
          ? `url(#${k.id('cross')})`
          : c.tone === 'cool'
            ? `url(#${k.id('flat')})`
            : null,
      stroke: c.tone ? pal[c.tone] : pal.ink,
      width: c.light ? 1.7 : 1.5,
      accFill: massy ? p.massA : c.light ? pal.accSee : explicit && !o.accFill ? p.massA : base.accFill,
      accHatch: massy || (explicit && !o.accFill) ? `url(#${k.id('massA')})` : null,
      accStroke: massy || (explicit && !o.accFill) ? pal.ink : pal.acc,
      accWidth: massy ? 1.8 : 1.9,
      double: c.light || explicit ? 1.9 : 0,
    };
  },
  // The highlight: a red printer's rule (a thick and a thin line) under the label, drawn left to right.
  swipe(k, box, o) {
    const col = o.color !== undefined && /^#/.test(o.color) ? o.color : k.pal.acc;
    const y = box.y + box.height * 0.97;
    const x0 = box.x - 1;
    const x1 = box.x + box.width + 1;
    const g = k.el('g', { 'data-swipe': '1' }, k.layer(o.layer ?? 'back'));
    const rule = (yy: number, w: number): SVGPathElement =>
      k.el(
        'path',
        {
          d: `M${f1(x0)} ${f1(yy)}L${f1(x1)} ${f1(yy)}`,
          fill: 'none',
          stroke: col,
          'stroke-width': w,
          'stroke-linecap': 'butt',
          pathLength: 1,
          'stroke-dasharray': '1 1',
          'stroke-dashoffset': 1,
        },
        g,
      );
    const a = rule(y, 1.9);
    const b = rule(y + 3.2, 0.8);
    let last = -1;
    return {
      el: g,
      set(value) {
        const v = clamp(value);
        if (Math.abs(v - last) < 1e-3) return;
        last = v;
        a.setAttribute('stroke-dashoffset', (1 - v).toFixed(3));
        b.setAttribute('stroke-dashoffset', (1 - clamp(v * 1.15)).toFixed(3));
      },
    };
  },
  // An engraved figure: every limb a hatched, outlined shape, with a few ground lines under the feet.
  figure(k, x, feetY, h, pose, o) {
    const pal = k.pal;
    const g = k.el('g', { 'data-figure': pose }, k.layer(o.layer ?? 'shapes'));
    const fct = o.facing === -1 ? -1 : 1;
    const acc = o.tone === 'acc';
    const X = (dx: number): number => x + dx * fct * h;
    const Y = (dy: number): number => feetY - dy * h;
    const col = acc ? pal.acc : pal.ink;
    const fillId = k.id('hatch');
    const sty = { fill: pal.paper, stroke: col, 'stroke-width': 1.5, 'stroke-linejoin': 'round' };
    const hat = (d: string): void => {
      k.el('path', { d, ...sty }, g);
      k.el('path', { d, fill: acc ? pal.acc : `url(#${fillId})`, opacity: acc ? 0.35 : 1 }, g);
    };
    // a limb: a tapered ribbon along a quadratic curve, closed with round ends
    const limb = (p0: Point, p1: Point, p2: Point, w0: number, w1: number): string => {
      const pts: Point[] = [];
      const N = 8;
      for (let i = 0; i <= N; i += 1) {
        const t = i / N;
        pts.push([
          (1 - t) * (1 - t) * p0[0] + 2 * t * (1 - t) * p1[0] + t * t * p2[0],
          (1 - t) * (1 - t) * p0[1] + 2 * t * (1 - t) * p1[1] + t * t * p2[1],
        ]);
      }
      const L: Point[] = [];
      const R: Point[] = [];
      pts.forEach((p, i) => {
        const a = at(pts, Math.max(0, i - 1));
        const b = at(pts, Math.min(N, i + 1));
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const n = Math.hypot(dx, dy) || 1;
        const w = (w0 + (w1 - w0) * (i / N)) / 2;
        L.push([p[0] - (dy / n) * w, p[1] + (dx / n) * w]);
        R.push([p[0] + (dy / n) * w, p[1] - (dx / n) * w]);
      });
      const all = L.concat(R.reverse());
      return `M${all.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}Z`;
    };
    const P = (a: Point): Point => [X(a[0]), Y(a[1])];
    const legs: readonly Tri[] =
      pose === 'walk'
        ? [
            [
              [-0.03, 0.46],
              [-0.1, 0.24],
              [-0.19, 0.02],
            ],
            [
              [0.03, 0.46],
              [0.09, 0.24],
              [0.2, 0.02],
            ],
          ]
        : [
            [
              [-0.04, 0.46],
              [-0.06, 0.24],
              [-0.07, 0.02],
            ],
            [
              [0.04, 0.46],
              [0.06, 0.24],
              [0.07, 0.02],
            ],
          ];
    const back: Tri =
      pose === 'walk'
        ? [
            [-0.11, 0.7],
            [-0.2, 0.58],
            [-0.24, 0.47],
          ]
        : [
            [-0.11, 0.7],
            [-0.15, 0.58],
            [-0.14, 0.45],
          ];
    const front: Tri =
      pose === 'point'
        ? [
            [0.11, 0.7],
            [0.25, 0.73],
            [0.4, 0.76],
          ]
        : pose === 'wave'
          ? [
              [0.11, 0.7],
              [0.2, 0.85],
              [0.22, 0.99],
            ]
          : pose === 'think'
            ? [
                [0.11, 0.69],
                [0.17, 0.58],
                [0.06, 0.8],
              ]
            : pose === 'walk'
              ? [
                  [0.11, 0.7],
                  [0.19, 0.6],
                  [0.25, 0.51],
                ]
              : [
                  [0.11, 0.7],
                  [0.15, 0.58],
                  [0.14, 0.45],
                ];
    // ground hatching
    for (let i = 0; i < 4; i += 1)
      k.el(
        'path',
        {
          d: `M${f1(x - h * (0.3 - i * 0.03))} ${f1(feetY + 2 + i * 2.4)}H${f1(x + h * (0.3 - i * 0.05))}`,
          stroke: pal.pencil,
          'stroke-width': 0.9,
          'stroke-linecap': 'round',
          opacity: 0.8,
        },
        g,
      );
    legs.forEach((l) => hat(limb(P(l[0]), P(l[1]), P(l[2]), h * 0.1, h * 0.07)));
    hat(limb(P(back[0]), P(back[1]), P(back[2]), h * 0.07, h * 0.05));
    hat(
      `M${f1(X(-0.12))} ${f1(Y(0.74))}Q${f1(X(0))} ${f1(Y(0.79))} ${f1(X(0.12))} ${f1(Y(0.74))}L${f1(X(0.09))} ${f1(Y(0.42))}L${f1(X(-0.09))} ${f1(Y(0.42))}Z`,
    );
    hat(limb(P(front[0]), P(front[1]), P(front[2]), h * 0.07, h * 0.05));
    hat(
      `M${f1(X(0.01) - h * 0.095)} ${f1(Y(0.885))}a${f1(h * 0.095)} ${f1(h * 0.095)} 0 1 0 ${f1(h * 0.19)} 0a${f1(h * 0.095)} ${f1(h * 0.095)} 0 1 0 ${f1(-h * 0.19)} 0Z`,
    );
    return g;
  },
  // Cream paper, a little ageing at the edges and a thin double plate border with corner marks.
  ground(k, H, g) {
    const pal = palette(k.pal.dark, k.pal.accent);
    k.el('rect', { x: 0, y: 0, width: 360, height: H, fill: pal.paper, 'data-bg': '1' }, g);
    const rg = k.el('radialGradient', { id: k.id('vig'), cx: 0.5, cy: 0.5, r: 0.75 }, k.defs);
    k.el('stop', { offset: 0.55, 'stop-color': pal.vig, 'stop-opacity': 0 }, rg);
    k.el('stop', { offset: 1, 'stop-color': pal.vig, 'stop-opacity': 1 }, rg);
    k.el('rect', { x: 0, y: 0, width: 360, height: H, fill: `url(#${k.id('vig')})`, 'data-bg': '1' }, g);
    const r = k.penFor('fox').rnd;
    for (let i = 0; i < 38; i += 1)
      k.el('circle', { cx: f1(r() * 360), cy: f1(r() * H), r: f1(0.5 + r() * 1.1), fill: pal.fox, 'data-bg': '1' }, g);
    const b = k.el('g', { fill: 'none', stroke: pal.ink2, 'data-bg': '1' }, g);
    k.el('rect', { x: 2.5, y: 2.5, width: 355, height: H - 5, 'stroke-width': 1.1, opacity: 0.75 }, b);
    k.el('rect', { x: 5, y: 5, width: 350, height: H - 10, 'stroke-width': 0.5, opacity: 0.6 }, b);
  },
});
