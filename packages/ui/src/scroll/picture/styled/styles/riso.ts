import { clamp, f1 } from '../util';
import type { Palette, PictureStyle, Point } from '../types';
import { mixHex } from './colour';
import { defineStyle, memoPalette } from './style';

/**
 * "Riso print" (round 6, #895). A two-ink risograph zine: federal blue for everything that has been reached, one fluorescent
 * pink for the piece the paragraph is about, on warm cream paper (screen-printed black in dark mode). Flat ink shapes, a second
 * pass of ink slightly off register, paper grain and a halftone fade in the ground, bold grotesk lettering. What is not reached
 * yet is only a pale tint of the blue; the highlight is a solid pink block that overprints the label.
 */
const FONT = '"Bricolage Grotesque", "Helvetica Neue", Arial, sans-serif';

interface RisoPalette extends Palette {
  readonly halftone: string;
  readonly speck: string;
  readonly fibre: string;
}

const PAL: Record<'light' | 'dark', Omit<RisoPalette, 'dark' | 'accent'>> = {
  light: {
    paper: '#F5EDDA',
    ink: '#1E35A8',
    ink2: '#3A4FB4',
    faint: '#4F62B4',
    pencil: '#7381CB',
    dot: '#E8DFC6',
    well: '#DDE1F2',
    rule: '#D9D0B6',
    onInk: '#F5EDDA',
    warm: '#6A2A94',
    warmSee: 'rgba(106,42,148,0.22)',
    cool: '#1E35A8',
    coolSee: 'rgba(30,53,168,0.18)',
    acc: '#FA2A94',
    accText: '#0B1560',
    accLine: '#FA2A94',
    onAcc: '#0B1560',
    swipe: '#FF6DBE',
    accSee: 'rgba(250,42,148,0.26)',
    halftone: 'rgba(30,53,168,0.30)',
    speck: '#F5EDDA',
    fibre: 'rgba(120,100,60,0.22)',
  },
  dark: {
    paper: '#0D0D12',
    ink: '#8296FF',
    ink2: '#A9B7FF',
    faint: '#8D9BE6',
    pencil: '#5C66A8',
    dot: '#1A1A22',
    well: '#23264D',
    rule: '#262634',
    onInk: '#0D0D12',
    warm: '#C79BFF',
    warmSee: 'rgba(199,155,255,0.22)',
    cool: '#8296FF',
    coolSee: 'rgba(130,150,255,0.20)',
    acc: '#FF5CB8',
    accText: '#FFC4E2',
    accLine: '#FF5CB8',
    onAcc: '#0D0D12',
    swipe: '#6E0A42',
    accSee: 'rgba(255,92,184,0.30)',
    halftone: 'rgba(130,150,255,0.30)',
    speck: '#0D0D12',
    fibre: 'rgba(255,255,255,0.07)',
  },
};

const palette = memoPalette((dark): RisoPalette => ({ dark, accent: 'pink', ...PAL[dark ? 'dark' : 'light'] }));

type Tri = readonly [Point, Point, Point];

export const riso: PictureStyle = defineStyle({
  id: 'riso',
  name: 'Riso print',
  short: 'Riso',
  blurb:
    'A two-ink risograph zine: federal blue for what is reached, one fluorescent pink block for what the paragraph is about, on warm cream paper with a little off-register ink, grain and halftone. Dark mode is a screen print on black.',
  suits: ['society', 'economics', 'history', 'computing', 'ideas'],
  font: { hand: FONT, serif: FONT },
  fonts: ['Bricolage Grotesque'],
  fontLoad: ['500 16px "Bricolage Grotesque"', '700 16px "Bricolage Grotesque"'],
  type: { upper: false, spacing: 0, weight: 500, italic: false },
  wobble: 0,
  accent: 'pink',
  accents: ['pink'],
  palette,
  halo: 3.2,
  defs(k, defs) {
    const pal = palette(k.pal.dark, k.pal.accent);
    const r = k.penFor('riso-defs').rnd;
    // Ink flecks: paper-coloured specks that drop out of a solid fill, like ink missing on a drum.
    const sp = k.el('pattern', { id: k.id('speck'), width: 30, height: 30, patternUnits: 'userSpaceOnUse' }, defs);
    for (let i = 0; i < 9; i += 1)
      k.el(
        'circle',
        { cx: f1(r() * 30), cy: f1(r() * 30), r: f1(0.5 + r() * 0.8), fill: pal.speck, opacity: f1(0.35 + r() * 0.35) },
        sp,
      );
    // Paper fibre for the ground.
    const fb = k.el('pattern', { id: k.id('fibre'), width: 90, height: 90, patternUnits: 'userSpaceOnUse' }, defs);
    for (let i = 0; i < 34; i += 1) {
      const x = r() * 90;
      const y = r() * 90;
      const a = r() * 6.28;
      const l = 1.5 + r() * 3.5;
      k.el(
        'path',
        {
          d: `M${f1(x)} ${f1(y)}l${f1(Math.cos(a) * l)} ${f1(Math.sin(a) * l)}`,
          stroke: pal.fibre,
          'stroke-width': 0.7,
          'stroke-linecap': 'round',
        },
        fb,
      );
    }
    for (let i = 0; i < 40; i += 1)
      k.el('circle', { cx: f1(r() * 90), cy: f1(r() * 90), r: f1(0.4 + r() * 0.5), fill: pal.fibre }, fb);
    // Halftone bands (dots grow towards the bottom edge).
    [0.7, 1.1, 1.5, 1.9].forEach((rad, i) => {
      const hp = k.el(
        'pattern',
        { id: k.id(`ht${i}`), width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
        defs,
      );
      k.el('circle', { cx: 3, cy: 3, r: rad, fill: pal.halftone }, hp);
    });
  },
  part(pal, o, c, base) {
    const k = c.k;
    const solid = !c.line && !c.light && !c.tone && !(o.fill && o.fill !== 'light');
    const pale = { stroke: pal.pencil, width: c.line ? 3 : 2.6, dash: null, opacity: 1 };
    if (c.line)
      return {
        ghost: pale,
        stroke: pal.ink,
        width: c.w,
        accStroke: pal.acc,
        accWidth: c.w + 1.4,
        glow: null,
        double: 0,
      };
    return {
      ghost: pale,
      fill: solid ? pal.ink : c.light ? pal.well : base.fill,
      stroke: c.tone ? pal[c.tone] : pal.ink,
      width: c.light ? 2.2 : 1.6,
      hatch: solid ? `url(#${k.id('speck')})` : null,
      accFill: solid ? pal.acc : c.light ? pal.accSee : base.accFill,
      accStroke: pal.ink,
      accWidth: 2.2,
      double: solid ? 1.5 : 0,
    };
  },
  // The highlight: a solid pink block that overprints the label, a little off register (right and down).
  swipe(k, box, o) {
    const dark = k.pal.dark;
    const x0 = box.x - 5 + 1.6;
    const x1 = box.x + box.width + 5 + 1.6;
    const y0 = box.y + box.height * 0.05 + 1.2;
    const y1 = box.y + box.height * 1.0 + 1.2;
    const cid = k.clipId();
    const cp = k.el('clipPath', { id: cid }, k.defs);
    const cr = k.el('rect', { x: x0 - 2, y: y0 - 4, width: 0, height: y1 - y0 + 8 }, cp);
    const block = k.el(
      'rect',
      {
        x: f1(x0),
        y: f1(y0),
        width: f1(x1 - x0),
        height: f1(y1 - y0),
        fill: o.color ?? k.pal.swipe,
        'clip-path': `url(#${cid})`,
        'data-swipe': '1',
        style: `mix-blend-mode:${dark ? 'screen' : 'multiply'}`,
      },
      k.layer(o.layer ?? 'labels'),
    );
    let last = -1;
    return {
      el: block,
      set(value) {
        const v = clamp(value);
        if (Math.abs(v - last) < 1e-3) return;
        last = v;
        cr.setAttribute('width', String(f1((x1 - x0 + 4) * v)));
      },
    };
  },
  // A flat blue silhouette, with a pale tint of the same ink a little off register behind it.
  figure(k, x, feetY, h, pose, o) {
    const pal = k.pal;
    const g = k.el('g', { 'data-figure': pose }, k.layer(o.layer ?? 'shapes'));
    const fct = o.facing === -1 ? -1 : 1;
    const col = o.tone === 'acc' ? pal.acc : pal.ink;
    const X = (dx: number): number => f1(x + dx * fct * h);
    const Y = (dy: number): number => f1(feetY - dy * h);
    const pt = (a: Point): string => `${X(a[0])} ${Y(a[1])}`;
    const limb = (pts: Tri): string => `M${pt(pts[0])}Q${pt(pts[1])} ${pt(pts[2])}`;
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
    const body = (parent: Element, c: string, dx: number, dy: number): void => {
      const b = k.el(
        'g',
        {
          fill: c,
          stroke: c,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          transform: dx ? `translate(${dx} ${dy})` : null,
        },
        parent,
      );
      k.el('circle', { cx: X(0.01), cy: Y(0.885), r: f1(h * 0.1), stroke: 'none' }, b);
      k.el(
        'path',
        {
          d: `M${pt([-0.12, 0.74])}Q${pt([0, 0.78])} ${pt([0.12, 0.74])}L${pt([0.09, 0.42])}L${pt([-0.09, 0.42])}Z`,
          'stroke-width': f1(h * 0.03),
        },
        b,
      );
      legs.forEach((l) => k.el('path', { d: limb(l), fill: 'none', 'stroke-width': f1(h * 0.085) }, b));
      [back, front].forEach((l) => k.el('path', { d: limb(l), fill: 'none', 'stroke-width': f1(h * 0.062) }, b));
    };
    body(g, o.tone === 'acc' ? pal.pencil : mixHex(pal.paper, pal.ink, 0.35), 2.2 * fct, 1.6);
    body(g, col, 0, 0);
    return g;
  },
  // Cream paper with fibre, a printer's tint bar and a registration mark in the corners (kept clear of the words).
  ground(k, H, g) {
    const pal = k.pal;
    k.el('rect', { x: 0, y: 0, width: 360, height: H, fill: pal.paper, 'data-bg': '1' }, g);
    k.el('rect', { x: 0, y: 0, width: 360, height: H, fill: `url(#${k.id('fibre')})`, 'data-bg': '1' }, g);
    const bar = k.el('g', { 'data-bg': '1' }, g);
    [1, 0.75, 0.5, 0.3, 0.15].forEach((opacity, i) =>
      k.el('rect', { x: 306 + i * 8, y: H - 4.5, width: 8, height: 3, fill: pal.ink, opacity }, bar),
    );
    const q = k.el('g', { stroke: pal.pencil, 'stroke-width': 1, fill: 'none', opacity: 0.85, 'data-bg': '1' }, g);
    k.el('circle', { cx: 349, cy: 11, r: 2.6 }, q);
    k.el('path', { d: 'M343 11h12M349 5v12' }, q);
  },
});
