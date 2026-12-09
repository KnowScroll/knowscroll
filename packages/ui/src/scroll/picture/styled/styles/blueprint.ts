import { at, clamp } from '../util';
import type { Palette, PictureStyle, Point } from '../types';
import { defineStyle, memoPalette } from './style';

/**
 * "Blueprint" (round 6, #895). An engineering drawing. Dark: a Prussian-blue sheet with a fine drafting grid and pale lines;
 * light: a whiteprint (blue-white sheet, deep blue lines). What is not reached yet is a thin dash-dot construction (centre)
 * line; reached parts are crisp lines with section hatching; the piece the paragraph is about turns signal amber. Lettering is
 * condensed capitals. The highlight is a dimension line (extension ticks, arrowheads) drawn under the label. The person is a
 * drafting mannequin in outline, with a dashed centre axis.
 */
const FONT = '"Barlow Condensed", "Roboto Condensed", "Arial Narrow", sans-serif';

interface BlueprintPalette extends Palette {
  readonly hatch: string;
  readonly hatchA: string;
  readonly grid: string;
  readonly gridMajor: string;
  readonly tint: string;
}

const PAL: Record<'light' | 'dark', Omit<BlueprintPalette, 'dark' | 'accent'>> = {
  light: {
    paper: '#EAF2FB',
    ink: '#0B2A5C',
    ink2: '#274C82',
    faint: '#476A9E',
    pencil: '#6A8AB8',
    dot: '#C7D9EE',
    well: '#DDE9F7',
    rule: '#B7CCE6',
    onInk: '#0B2A5C',
    warm: '#B03A2E',
    warmSee: 'rgba(176,58,46,0.12)',
    cool: '#0B6E99',
    coolSee: 'rgba(11,110,153,0.12)',
    acc: '#C25F00',
    accText: '#9A4A00',
    accLine: '#C25F00',
    onAcc: '#0B2A5C',
    swipe: 'rgba(194,95,0,0.18)',
    accSee: 'rgba(224,128,10,0.20)',
    grid: 'rgba(40,92,170,0.13)',
    gridMajor: 'rgba(40,92,170,0.26)',
    hatch: 'rgba(11,42,92,0.26)',
    hatchA: 'rgba(194,95,0,0.42)',
    tint: 'rgba(11,42,92,0.07)',
  },
  dark: {
    paper: '#0C2A4F',
    ink: '#EAF4FF',
    ink2: '#C3D8F0',
    faint: '#A0BEE0',
    pencil: '#6F97C7',
    dot: '#17375F',
    well: '#143A68',
    rule: '#2A5287',
    onInk: '#EAF4FF',
    warm: '#FF9E8F',
    warmSee: 'rgba(255,158,143,0.14)',
    cool: '#7FDCFF',
    coolSee: 'rgba(127,220,255,0.14)',
    acc: '#FFB627',
    accText: '#FFC759',
    accLine: '#FFB627',
    onAcc: '#EAF4FF',
    swipe: 'rgba(255,182,39,0.22)',
    accSee: 'rgba(255,182,39,0.20)',
    grid: 'rgba(150,200,255,0.085)',
    gridMajor: 'rgba(150,200,255,0.20)',
    hatch: 'rgba(234,244,255,0.26)',
    hatchA: 'rgba(255,182,39,0.40)',
    tint: 'rgba(234,244,255,0.07)',
  },
};

const palette = memoPalette((dark): BlueprintPalette => ({ dark, accent: 'amber', ...PAL[dark ? 'dark' : 'light'] }));

const ROUND = { 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;

export const blueprint: PictureStyle = defineStyle({
  id: 'blueprint',
  name: 'Blueprint',
  short: 'Blueprint',
  blurb:
    'An engineering drawing: a Prussian-blue sheet (a blue-white whiteprint in light) with a fine drafting grid, thin construction lines for what is still to come, crisp hatched parts once reached, condensed capital lettering, one signal-amber accent, a dimension line under the current label and a drafting mannequin.',
  suits: ['computing', 'physics', 'machine learning', 'space'],
  font: { hand: FONT, serif: FONT },
  fonts: ['Barlow Condensed'],
  fontLoad: ['500 16px "Barlow Condensed"', '600 16px "Barlow Condensed"'],
  type: { upper: true, spacing: 0.045, weight: 500, italic: false },
  wobble: 0,
  accent: 'amber',
  accents: ['amber'],
  palette,
  halo: 3.4,
  defs(k, defs) {
    const p = palette(k.pal.dark, k.pal.accent);
    const h = k.el(
      'pattern',
      { id: k.id('hatch'), width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      defs,
    );
    k.el('path', { d: 'M0 2.5H5', stroke: p.hatch, 'stroke-width': 0.8 }, h);
    const a = k.el(
      'pattern',
      { id: k.id('hatchA'), width: 4.5, height: 4.5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      defs,
    );
    k.el('path', { d: 'M0 2.25H4.5', stroke: p.hatchA, 'stroke-width': 0.9 }, a);
  },
  part(pal, o, c, base) {
    const solid = !c.line && !c.light && !c.tone && !(o.fill && o.fill !== 'light');
    return {
      // not reached: a thin dash-dot construction line
      ghost: { stroke: pal.pencil, width: c.line ? 1.3 : 1.2, dash: '9 3 2 3', opacity: 1 },
      fill: solid ? palette(pal.dark, pal.accent).tint : base.fill,
      hatch: solid ? `url(#${c.k.id('hatch')})` : null,
      stroke: c.tone ? pal[c.tone] : pal.ink,
      width: c.line ? Math.max(1.8, c.w * 0.75) : 1.8,
      reveal: 'draw',
      double: 0,
      accFill: c.line ? 'none' : pal.accSee,
      accHatch: c.line || c.light ? null : `url(#${c.k.id('hatchA')})`,
      accStroke: pal.acc,
      accWidth: c.line ? Math.max(2.4, c.w * 0.9) : 2.2,
      glow: c.line ? pal.swipe : null,
    };
  },
  // A dimension line under the label: extension ticks, a line with arrowheads at both ends, drawn from the left.
  swipe(k, box, o) {
    const color = o.color ?? k.pal.acc;
    const y = box.y + box.height + 1.5;
    const x0 = box.x - 3;
    const x1 = box.x + box.width + 3;
    const g = k.el(
      'g',
      {
        'data-swipe': '1',
        fill: 'none',
        stroke: color,
        'stroke-linecap': 'butt',
        'stroke-linejoin': 'miter',
      },
      k.layer(o.layer ?? 'back'),
    );
    const line = k.el(
      'path',
      {
        d: `M${x0.toFixed(1)} ${y.toFixed(1)}H${x1.toFixed(1)}`,
        'stroke-width': 1.5,
        pathLength: 1,
        'stroke-dasharray': '1 1',
        'stroke-dashoffset': 1,
      },
      g,
    );
    const ends = k.el(
      'path',
      {
        d: `M${x0.toFixed(1)} ${(y - 6).toFixed(1)}V${(y + 4).toFixed(1)}M${x1.toFixed(1)} ${(y - 6).toFixed(1)}V${(y + 4).toFixed(1)}M${(x0 + 6).toFixed(1)} ${(y - 2.2).toFixed(1)}L${x0.toFixed(1)} ${y.toFixed(1)}L${(x0 + 6).toFixed(1)} ${(y + 2.2).toFixed(1)}M${(x1 - 6).toFixed(1)} ${(y - 2.2).toFixed(1)}L${x1.toFixed(1)} ${y.toFixed(1)}L${(x1 - 6).toFixed(1)} ${(y + 2.2).toFixed(1)}`,
        'stroke-width': 1.4,
        opacity: 0,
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
        line.setAttribute('stroke-dashoffset', (1 - v).toFixed(3));
        ends.setAttribute('opacity', clamp((v - 0.5) / 0.5).toFixed(3));
      },
    };
  },
  // A drafting mannequin in outline: oval head, capsule limbs, jointed with small circles, a dashed centre axis.
  figure(k, x, feetY, h, pose, o) {
    const g = k.el('g', { 'data-figure': pose }, k.layer(o.layer ?? 'shapes'));
    const f = o.facing === -1 ? -1 : 1;
    const c = o.tone === 'acc' ? k.pal.acc : k.pal.ink;
    const paper = k.pal.paper;
    const X = (dx: number): number => x + dx * f * h;
    const Y = (dy: number): number => feetY - dy * h;
    const sw = 1.5;
    k.el(
      'path',
      {
        d: `M${x.toFixed(1)} ${Y(1.04).toFixed(1)}V${(feetY + 3).toFixed(1)}`,
        fill: 'none',
        stroke: k.pal.pencil,
        'stroke-width': 1,
        'stroke-dasharray': '6 2 1.5 2',
      },
      g,
    );
    const shapes: { d: string; w: number }[] = [];
    const limb = (pts: readonly Point[], wd: number): void => {
      shapes.push({ d: `M${pts.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join('L')}`, w: wd });
    };
    const lw = h * 0.062;
    const aw = h * 0.048;
    // legs
    if (pose === 'walk') {
      limb(
        [
          [X(-0.02), Y(0.42)],
          [X(-0.1), Y(0.22)],
          [X(-0.17), Y(0.03)],
        ],
        lw,
      );
      limb(
        [
          [X(0.02), Y(0.42)],
          [X(0.09), Y(0.22)],
          [X(0.16), Y(0.03)],
        ],
        lw,
      );
    } else {
      limb(
        [
          [X(-0.045), Y(0.42)],
          [X(-0.055), Y(0.22)],
          [X(-0.06), Y(0.03)],
        ],
        lw,
      );
      limb(
        [
          [X(0.045), Y(0.42)],
          [X(0.055), Y(0.22)],
          [X(0.06), Y(0.03)],
        ],
        lw,
      );
    }
    // arms
    const back: Point[] = [
      [X(-0.1), Y(0.71)],
      [X(-0.15), Y(0.57)],
      [X(-0.14), Y(0.44)],
    ];
    let fwd: Point[] = [
      [X(0.1), Y(0.71)],
      [X(0.15), Y(0.57)],
      [X(0.14), Y(0.44)],
    ];
    if (pose === 'point')
      fwd = [
        [X(0.1), Y(0.71)],
        [X(0.23), Y(0.72)],
        [X(0.38), Y(0.76)],
      ];
    else if (pose === 'wave')
      fwd = [
        [X(0.1), Y(0.71)],
        [X(0.2), Y(0.84)],
        [X(0.2), Y(0.99)],
      ];
    else if (pose === 'think')
      fwd = [
        [X(0.1), Y(0.71)],
        [X(0.17), Y(0.6)],
        [X(0.07), Y(0.79)],
      ];
    else if (pose === 'walk') {
      limb(
        [
          [X(-0.1), Y(0.71)],
          [X(-0.18), Y(0.58)],
          [X(-0.22), Y(0.47)],
        ],
        aw,
      );
      fwd = [
        [X(0.1), Y(0.71)],
        [X(0.17), Y(0.6)],
        [X(0.23), Y(0.5)],
      ];
    }
    if (pose !== 'walk') limb(back, aw);
    limb(fwd, aw);
    // trunk: chest and pelvis as fat strokes, neck
    shapes.push({
      d: `M${X(0).toFixed(1)} ${Y(0.7).toFixed(1)}L${X(0).toFixed(1)} ${Y(0.6).toFixed(1)}`,
      w: h * 0.165,
    });
    shapes.push({
      d: `M${X(0).toFixed(1)} ${Y(0.5).toFixed(1)}L${X(0).toFixed(1)} ${Y(0.46).toFixed(1)}`,
      w: h * 0.12,
    });
    shapes.push({
      d: `M${X(0).toFixed(1)} ${Y(0.755).toFixed(1)}L${X(0).toFixed(1)} ${Y(0.8).toFixed(1)}`,
      w: h * 0.035,
    });
    // union outline: every part stroked wide in ink, then again narrower in paper
    shapes.forEach((s) =>
      k.el('path', { d: s.d, fill: 'none', stroke: c, 'stroke-width': (s.w + sw * 2).toFixed(1), ...ROUND }, g),
    );
    k.el(
      'ellipse',
      {
        cx: X(0.008).toFixed(1),
        cy: Y(0.885).toFixed(1),
        rx: (h * 0.062 + sw).toFixed(1),
        ry: (h * 0.083 + sw).toFixed(1),
        fill: c,
      },
      g,
    );
    shapes.forEach((s) =>
      k.el('path', { d: s.d, fill: 'none', stroke: paper, 'stroke-width': s.w.toFixed(1), ...ROUND }, g),
    );
    k.el(
      'ellipse',
      {
        cx: X(0.008).toFixed(1),
        cy: Y(0.885).toFixed(1),
        rx: (h * 0.062).toFixed(1),
        ry: (h * 0.083).toFixed(1),
        fill: paper,
      },
      g,
    );
    // joints
    const jr = Math.max(1.5, h * 0.016);
    const joints: Point[] = [
      [X(0), Y(0.5)],
      [X(0), Y(0.7)],
      [X(-0.055), Y(0.22)],
      [X(0.055), Y(0.22)],
      at(back, 1),
      at(fwd, 1),
      [X(0), Y(0.64)],
    ];
    joints.forEach(([a, b]) =>
      k.el(
        'circle',
        { cx: a.toFixed(1), cy: b.toFixed(1), r: jr.toFixed(1), fill: 'none', stroke: c, 'stroke-width': 1 },
        g,
      ),
    );
    return g;
  },
  // The sheet: pale grid with heavier lines every fifth, corner registration marks.
  ground(k, H, g) {
    const p = palette(k.pal.dark, k.pal.accent);
    const W = 360;
    k.el('rect', { x: 0, y: 0, width: W, height: H, fill: p.paper, 'data-bg': '1' }, g);
    const s = 12;
    const grid = (name: string, size: number, color: string, width: number): string => {
      const pattern = k.el(
        'pattern',
        { id: k.id(name), width: size, height: size, patternUnits: 'userSpaceOnUse' },
        k.defs,
      );
      k.el(
        'path',
        { d: `M${size} 0V${size}M0 ${size}H${size}`, stroke: color, 'stroke-width': width, fill: 'none' },
        pattern,
      );
      return `url(#${k.id(name)})`;
    };
    k.el('rect', { x: 0, y: 0, width: W, height: H, fill: grid('gm', s, p.grid, 0.6), 'data-bg': '1' }, g);
    k.el('rect', { x: 0, y: 0, width: W, height: H, fill: grid('gM', s * 5, p.gridMajor, 0.8), 'data-bg': '1' }, g);
    // registration marks in the four corners
    const m = 4;
    const L = 7;
    const d = `M${m} ${m + L}V${m}H${m + L}M${W - m - L} ${m}H${W - m}V${m + L}M${m} ${H - m - L}V${H - m}H${m + L}M${W - m - L} ${H - m}H${W - m}V${H - m - L}`;
    k.el('path', { d, fill: 'none', stroke: p.pencil, 'stroke-width': 1, 'data-bg': '1' }, g);
  },
});
