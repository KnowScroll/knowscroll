import type { Palette, PictureStyle, Point } from '../types';
import { FONT_HAND, defineStyle } from './style';

/**
 * "Sketchbook" (round 4's look B, kept as its own style in round 6, #895). After Wait But Why: the whole drawing is
 * pencilled in from the start, each paragraph inks in its piece with a wobbly double line and light hatching, words are
 * handwritten, the piece the paragraph is about gets a yellow marker swipe, and a stick figure stands in for a person.
 */
const PAL: Record<'light' | 'dark', Omit<Palette, 'dark' | 'accent'>> = {
  light: {
    paper: '#FFFDF7',
    ink: '#1E1E1E',
    ink2: '#3C3A35',
    faint: '#66635B',
    pencil: '#B4AF9F',
    dot: '#ECE6D4',
    well: '#F6F1E1',
    rule: '#E2DCCB',
    onInk: '#1E1E1E',
    warm: '#B8450F',
    warmSee: 'rgba(184,69,15,0.13)',
    cool: '#2F6FDB',
    coolSee: 'rgba(47,111,219,0.13)',
    acc: '#F5B700',
    accText: '#1E1E1E',
    accLine: '#1E1E1E',
    onAcc: '#1E1E1E',
    swipe: 'rgba(245,183,0,0.55)',
    accSee: 'rgba(245,183,0,0.42)',
    hatch: 'rgba(30,30,30,0.30)',
  },
  dark: {
    paper: '#1A1D1F',
    ink: '#EDEDE6',
    ink2: '#CFCFC6',
    faint: '#A3A39A',
    pencil: '#5E625F',
    dot: '#262A2C',
    well: '#23272A',
    rule: '#33383A',
    onInk: '#EDEDE6',
    warm: '#FF9A66',
    warmSee: 'rgba(255,154,102,0.16)',
    cool: '#7FA8FF',
    coolSee: 'rgba(127,168,255,0.16)',
    acc: '#F5B700',
    accText: '#F7C948',
    accLine: '#F5B700',
    onAcc: '#1A1D1F',
    swipe: 'rgba(245,183,0,0.30)',
    accSee: 'rgba(245,183,0,0.30)',
    hatch: 'rgba(237,237,230,0.26)',
  },
};

export const sketch: PictureStyle = defineStyle({
  id: 'sketch',
  name: 'Sketchbook',
  short: 'Sketchbook',
  blurb:
    'After Wait But Why: the whole drawing pencilled in from the start, each paragraph inks in its piece with a wobbly line and light hatching, handwritten words, a yellow marker swipe on the current piece, a stick figure.',
  suits: ['everyday', 'psychology', 'ideas', 'body', 'machine learning'],
  font: { hand: FONT_HAND, serif: FONT_HAND },
  fonts: ['Patrick Hand'],
  fontLoad: ['16px "Patrick Hand"'],
  wobble: 1.5,
  accent: 'marker',
  accents: ['marker'],
  palette: (dark): Palette => ({ dark, accent: 'marker', ...PAL[dark ? 'dark' : 'light'] }),
  defs(k, defs) {
    const p = k.el(
      'pattern',
      { id: k.id('hatch'), width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-40)' },
      defs,
    );
    k.el('path', { d: 'M0 3.5H7', stroke: k.pal.hatch, 'stroke-width': 1.1 }, p);
    const q = k.el(
      'pattern',
      { id: k.id('hatchA'), width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-40)' },
      defs,
    );
    k.el(
      'path',
      { d: 'M0 3H6', stroke: k.pal.dark ? 'rgba(245,183,0,0.55)' : 'rgba(30,30,30,0.22)', 'stroke-width': 1.1 },
      q,
    );
  },
  part(pal, o, c, base) {
    const solid = !c.line && !c.light && !c.tone && !(o.fill && o.fill !== 'light');
    return {
      ghost: { stroke: pal.pencil, width: c.line ? 1.4 : 1.3, dash: null, opacity: 1 },
      fill: solid ? pal.well : base.fill,
      hatch: solid ? `url(#${c.k.id('hatch')})` : null,
      width: c.line ? Math.max(2, c.w * 0.8) : 1.9,
      double: c.line ? 0 : 1.1,
      reveal: 'draw',
      accFill: c.line ? 'none' : pal.accSee,
      accHatch: c.line || c.light ? null : `url(#${c.k.id('hatchA')})`,
      accStroke: pal.ink,
      accWidth: c.line ? Math.max(2.4, c.w * 0.9) : 2,
    };
  },
  // A stick figure: round head, line body, arms by pose.
  figure(k, x, feetY, h, pose, o) {
    const g = k.el('g', { 'data-figure': pose }, k.layer(o.layer ?? 'shapes'));
    const f = o.facing === -1 ? -1 : 1;
    const c = o.tone === 'acc' ? k.pal.acc : k.pal.ink;
    const X = (dx: number): number => x + dx * f * h;
    const Y = (dy: number): number => feetY - dy * h;
    const p = k.penFor(`fig${x.toFixed(0)}`);
    const st = {
      fill: 'none',
      stroke: c,
      'stroke-width': Math.max(1.8, h * 0.035).toFixed(1),
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    };
    const ln = (pts: readonly Point[]): void => {
      k.el('path', { d: p.curve(pts, 0.5), ...st }, g);
    };
    k.el('path', { d: p.circle(X(0), Y(0.86), h * 0.115, 0.6), ...st, fill: k.pal.paper }, g);
    ln([
      [X(0), Y(0.745)],
      [X(0.005), Y(0.6)],
      [X(0), Y(0.42)],
    ]);
    if (pose === 'walk') {
      ln([
        [X(0), Y(0.42)],
        [X(-0.1), Y(0.2)],
        [X(-0.18), Y(0)],
      ]);
      ln([
        [X(0), Y(0.42)],
        [X(0.09), Y(0.2)],
        [X(0.18), Y(0)],
      ]);
    } else {
      ln([
        [X(0), Y(0.42)],
        [X(-0.06), Y(0.2)],
        [X(-0.1), Y(0)],
      ]);
      ln([
        [X(0), Y(0.42)],
        [X(0.06), Y(0.2)],
        [X(0.1), Y(0)],
      ]);
    }
    const sh: Point = [X(0), Y(0.66)];
    ln([sh, [X(-0.12), Y(0.55)], [X(-0.16), Y(0.44)]]);
    if (pose === 'point') ln([sh, [X(0.18), Y(0.68)], [X(0.36), Y(0.72)]]);
    else if (pose === 'wave') ln([sh, [X(0.14), Y(0.8)], [X(0.18), Y(0.98)]]);
    else if (pose === 'think') ln([sh, [X(0.14), Y(0.6)], [X(0.06), Y(0.76)]]);
    else ln([sh, [X(0.12), Y(0.55)], [X(0.16), Y(0.44)]]);
    k.el(
      'circle',
      { cx: X(0.04).toFixed(1), cy: Y(0.875).toFixed(1), r: Math.max(0.9, h * 0.012).toFixed(1), fill: c },
      g,
    );
    return g;
  },
  // Plain sketchbook paper.
  ground(k, H, g) {
    k.el('rect', { x: 0, y: 0, width: 360, height: H, fill: k.pal.paper, 'data-bg': '1' }, g);
  },
});
