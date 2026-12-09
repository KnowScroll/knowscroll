import { clamp, rng } from '../util';
import type { Palette, PictureStyle, Point } from '../types';
import { defineStyle, memoPalette } from './style';

/**
 * "Chalkboard" (round 6, #895). A teacher's board. Dark: a slate board with chalk-dust smudges and eraser wipes in the ground,
 * grainy off-white chalk lines (the grain is a speckled pattern used as the stroke, doubled with a slight offset, so nothing is
 * a filter on a part), faint broken chalk for what is not reached yet, yellow chalk for the piece the paragraph is about.
 * Light: a whiteboard, navy marker with dry streaks, one red marker accent. The highlight is a double underline scribble. The
 * person is a chalk stick figure with a face (and a pointer stick when pointing). Lettering is Schoolbell.
 */
const HAND = '"Schoolbell", "Patrick Hand", "Comic Neue", "Chalkboard SE", sans-serif';

interface ChalkPalette extends Palette {
  readonly hatch: string;
  readonly hatchA: string;
  readonly tint: string;
}

const PAL: Record<'light' | 'dark', Omit<ChalkPalette, 'dark' | 'accent'>> = {
  light: {
    paper: '#F7F9F8',
    ink: '#122850',
    ink2: '#33466B',
    faint: '#566684',
    pencil: '#8591A8',
    dot: '#E3E8EC',
    well: '#EDF1F3',
    rule: '#D5DCE4',
    onInk: '#122850',
    warm: '#9C4A0A',
    warmSee: 'rgba(156,74,10,0.10)',
    cool: '#1767B0',
    coolSee: 'rgba(23,103,176,0.10)',
    acc: '#D3222F',
    accText: '#B8192A',
    accLine: '#D3222F',
    onAcc: '#122850',
    swipe: 'rgba(211,34,47,0.16)',
    accSee: 'rgba(211,34,47,0.13)',
    hatch: 'rgba(18,40,80,0.34)',
    hatchA: 'rgba(211,34,47,0.5)',
    tint: 'rgba(18,40,80,0.045)',
  },
  dark: {
    paper: '#25322F',
    ink: '#F3F0E6',
    ink2: '#D9D6CA',
    faint: '#B2BBB3',
    pencil: '#82928C',
    dot: '#2D3B37',
    well: '#2F3F3B',
    rule: '#42524D',
    onInk: '#F3F0E6',
    warm: '#FFA48E',
    warmSee: 'rgba(255,164,142,0.13)',
    cool: '#93D6F5',
    coolSee: 'rgba(147,214,245,0.13)',
    acc: '#F7D75A',
    accText: '#F7D75A',
    accLine: '#F7D75A',
    onAcc: '#F3F0E6',
    swipe: 'rgba(247,215,90,0.20)',
    accSee: 'rgba(247,215,90,0.17)',
    hatch: 'rgba(243,240,230,0.34)',
    hatchA: 'rgba(247,215,90,0.42)',
    tint: 'rgba(243,240,230,0.06)',
  },
};

const palette = memoPalette((dark): ChalkPalette => ({ dark, accent: 'chalk', ...PAL[dark ? 'dark' : 'light'] }));

/** One path of many tiny round dots (a single element instead of hundreds). */
function dots(r: () => number, n: number, W: number, H: number, lo: number, hi: number): string {
  let d = '';
  for (let i = 0; i < n; i += 1) {
    const x = r() * W;
    const y = r() * H;
    d += `M${x.toFixed(1)} ${y.toFixed(1)}h${(lo + r() * (hi - lo)).toFixed(1)}`;
  }
  return d;
}

export const chalk: PictureStyle = defineStyle({
  id: 'chalk',
  name: 'Chalkboard',
  short: 'Chalkboard',
  blurb:
    "A teacher's board: slate with chalk dust (a whiteboard with markers in light), grainy double-struck chalk lines, faint broken chalk for what is still to come, one yellow chalk (red marker) accent, a scribbled double underline and a chalk stick figure.",
  suits: ['physics', 'machine learning', 'space', 'ideas'],
  font: { hand: HAND, serif: HAND },
  fonts: ['Schoolbell'],
  fontLoad: ['16px "Schoolbell"'],
  type: { upper: false, spacing: 0, weight: 400, italic: false },
  wobble: 1.25,
  accent: 'chalk',
  accents: ['chalk'],
  palette,
  halo: 3.2,
  defs(k, defs) {
    const p = palette(k.pal.dark, k.pal.accent);
    const dark = p.dark;
    // grainy stroke paints: a tile of tiny specks over a half-strength base; the marker version has dry streaks instead
    const tex = (name: string, col: string): void => {
      const r = rng(`chalk-${name}${dark ? 'd' : 'l'}`);
      const S = 40;
      const t = k.el('pattern', { id: k.id(name), width: S, height: S, patternUnits: 'userSpaceOnUse' }, defs);
      if (dark) {
        k.el('rect', { width: S, height: S, fill: col, opacity: 0.66 }, t);
        k.el(
          'path',
          { d: dots(r, 120, S, S, 0.1, 0.6), stroke: col, 'stroke-width': 1.1, 'stroke-linecap': 'round' },
          t,
        );
        k.el(
          'path',
          {
            d: dots(r, 70, S, S, 0.1, 0.5),
            stroke: p.paper,
            'stroke-width': 0.9,
            'stroke-linecap': 'round',
            opacity: 0.6,
          },
          t,
        );
      } else {
        k.el('rect', { width: S, height: S, fill: col, opacity: 0.93 }, t);
        let d = '';
        for (let i = 0; i < 16; i += 1) {
          const x = r() * S;
          const y = r() * S;
          const l = 4 + r() * 12;
          d += `M${x.toFixed(1)} ${y.toFixed(1)}l${(l * 0.9).toFixed(1)} ${(l * 0.4).toFixed(1)}`;
        }
        k.el('path', { d, stroke: p.paper, 'stroke-width': 0.7, 'stroke-linecap': 'round', opacity: 0.45 }, t);
      }
    };
    tex('t-ink', p.ink);
    tex('t-acc', p.acc);
    tex('t-warm', p.warm);
    tex('t-cool', p.cool);
    // diagonal chalk hatching, broken into uneven dashes
    const hatch = (name: string, col: string, gap: number, wd: number): void => {
      const h = k.el(
        'pattern',
        { id: k.id(name), width: gap, height: gap, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-38)' },
        defs,
      );
      k.el(
        'path',
        {
          d: `M0 ${gap / 2}H${gap}`,
          stroke: col,
          'stroke-width': wd,
          'stroke-dasharray': `${gap * 0.7} ${gap * 0.18} ${gap * 0.4} ${gap * 0.2}`,
          'stroke-linecap': 'round',
        },
        h,
      );
    };
    hatch('hatch', p.hatch, 7, 1.3);
    hatch('hatchA', p.hatchA, 6, 1.4);
  },
  part(pal, o, c, base) {
    const p = palette(pal.dark, pal.accent);
    const solid = !c.line && !c.light && !c.tone && !(o.fill && o.fill !== 'light');
    const t = (n: string): string => `url(#${c.k.id(n)})`;
    const tone = c.tone ?? 'ink';
    return {
      ghost: { stroke: pal.pencil, width: c.line ? 1.7 : 1.6, dash: '7 5 2.5 5', opacity: 1 },
      fill: solid ? p.tint : base.fill,
      hatch: solid ? t('hatch') : null,
      stroke: t(`t-${tone}`),
      width: pal.dark ? (c.line ? Math.max(2.3, c.w * 0.85) : 2.3) : c.line ? Math.max(3, c.w) : 2.9,
      double: pal.dark ? 1.1 : 0.7,
      reveal: 'draw',
      accFill: c.line ? 'none' : pal.accSee,
      accHatch: c.line || c.light ? null : t('hatchA'),
      accStroke: t('t-acc'),
      accWidth: pal.dark ? (c.line ? Math.max(2.8, c.w * 0.95) : 2.7) : c.line ? Math.max(3.4, c.w * 1.1) : 3.3,
      glow: c.line ? pal.swipe : null,
    };
  },
  // Two scribbled underline passes, left to right then back, in the accent chalk / marker.
  swipe(k, box, o) {
    const p = k.penFor(`sw${box.x.toFixed(0)}:${box.y.toFixed(0)}`);
    const r = p.rnd;
    const y = box.y + box.height * 0.97 + 1.5;
    const x0 = box.x - 3;
    const x1 = box.x + box.width + 3;
    const w = x1 - x0;
    const pass1: Point[] = [
      [x0, y + r()],
      [x0 + w * 0.3, y - 1.4 + r()],
      [x0 + w * 0.65, y + 0.6 + r()],
      [x1, y - 1 + r()],
    ];
    const pass2: Point[] = [
      [x1 + 1, y + 4.8],
      [x0 + w * 0.7, y + 5.6 + r()],
      [x0 + w * 0.35, y + 4.6 + r()],
      [x0 + 5, y + 5.8 + r()],
    ];
    const start = pass2[0] ?? [x1 + 1, y + 4.8];
    const d = `${p.curve(pass1, 0.5)}L${start[0].toFixed(1)} ${start[1].toFixed(1)}${p.curve(pass2, 0.5).replace(/^M[^C]*/, '')}`;
    const col = o.color ?? `url(#${k.id('t-acc')})`;
    const line = k.el(
      'path',
      {
        d,
        fill: 'none',
        stroke: col,
        'stroke-width': k.pal.dark ? 2.5 : 2.8,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        pathLength: 1,
        'stroke-dasharray': '1 1',
        'stroke-dashoffset': 1,
        opacity: 0,
        'data-swipe': '1',
      },
      k.layer(o.layer ?? 'back'),
    );
    let last = -1;
    return {
      el: line,
      set(value) {
        const v = clamp(value);
        if (Math.abs(v - last) < 1e-3) return;
        last = v;
        line.setAttribute('stroke-dashoffset', (1 - v).toFixed(3));
        line.setAttribute('opacity', v > 0 ? '1' : '0');
      },
    };
  },
  // A chalk stick figure: loop head with a small face, double-struck body and limbs; a pointer stick when pointing.
  figure(k, x, feetY, h, pose, o) {
    const g = k.el('g', { 'data-figure': pose }, k.layer(o.layer ?? 'shapes'));
    const f = o.facing === -1 ? -1 : 1;
    const acc = o.tone === 'acc';
    const col = `url(#${k.id(acc ? 't-acc' : 't-ink')})`;
    const X = (dx: number): number => x + dx * f * h;
    const Y = (dy: number): number => feetY - dy * h;
    const p = k.penFor(`fig${x.toFixed(0)}`);
    const wd = Math.max(2.2, h * 0.04).toFixed(1);
    const st = { fill: 'none', stroke: col, 'stroke-width': wd, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    const ln = (pts: readonly Point[], extra?: Record<string, string>): void => {
      const d = p.curve(pts, 0.5);
      k.el('path', { d, ...st, ...extra }, g);
      k.el(
        'path',
        {
          d,
          transform: 'translate(0.9 0.6)',
          opacity: 0.7,
          ...st,
          ...extra,
          'stroke-width': (Number(wd) * 0.55).toFixed(1),
        },
        g,
      );
    };
    const hr = h * 0.11;
    const hx = X(0);
    const hy = Y(0.86);
    ln([
      [hx + hr * 0.2, hy - hr],
      [hx + hr, hy - hr * 0.1],
      [hx + hr * 0.1, hy + hr],
      [hx - hr, hy + hr * 0.1],
      [hx - hr * 0.2, hy - hr * 1.02],
      [hx + hr * 0.7, hy - hr * 0.65],
    ]);
    const ef = Math.max(1, h * 0.014).toFixed(1);
    [-0.38, 0.28].forEach((dx) =>
      k.el('circle', { cx: (hx + dx * hr * f).toFixed(1), cy: (hy - hr * 0.12).toFixed(1), r: ef, fill: col }, g),
    );
    k.el(
      'path',
      {
        d: `M${(hx - hr * 0.42 * f).toFixed(1)} ${(hy + hr * 0.38).toFixed(1)}Q${hx.toFixed(1)} ${(hy + hr * 0.78).toFixed(1)} ${(hx + hr * 0.42 * f).toFixed(1)} ${(hy + hr * 0.36).toFixed(1)}`,
        fill: 'none',
        stroke: col,
        'stroke-width': (Number(wd) * 0.6).toFixed(1),
        'stroke-linecap': 'round',
      },
      g,
    );
    ln([
      [X(0), Y(0.745)],
      [X(0.01), Y(0.6)],
      [X(0), Y(0.42)],
    ]);
    if (pose === 'walk') {
      ln([
        [X(0), Y(0.42)],
        [X(-0.1), Y(0.2)],
        [X(-0.18), Y(0.01)],
      ]);
      ln([
        [X(0), Y(0.42)],
        [X(0.09), Y(0.2)],
        [X(0.18), Y(0.01)],
      ]);
    } else {
      ln([
        [X(0), Y(0.42)],
        [X(-0.06), Y(0.2)],
        [X(-0.1), Y(0.01)],
      ]);
      ln([
        [X(0), Y(0.42)],
        [X(0.06), Y(0.2)],
        [X(0.1), Y(0.01)],
      ]);
    }
    const sh: Point = [X(0), Y(0.66)];
    ln([sh, [X(-0.12), Y(0.55)], [X(-0.16), Y(0.44)]]);
    if (pose === 'point') {
      ln([sh, [X(0.17), Y(0.69)], [X(0.31), Y(0.73)]]);
      ln(
        [
          [X(0.27), Y(0.6)],
          [X(0.4), Y(0.8)],
          [X(0.56), Y(1.0)],
        ],
        { 'stroke-width': (Number(wd) * 0.8).toFixed(1) },
      );
    } else if (pose === 'wave') ln([sh, [X(0.14), Y(0.8)], [X(0.18), Y(0.98)]]);
    else if (pose === 'think') ln([sh, [X(0.14), Y(0.6)], [X(0.06), Y(0.76)]]);
    else ln([sh, [X(0.12), Y(0.55)], [X(0.16), Y(0.44)]]);
    return g;
  },
  // The board: slate with eraser wipes, soft dust patches and loose dust (a whiteboard with faint grey wipes in light).
  ground(k, H, g) {
    const p = palette(k.pal.dark, k.pal.accent);
    const W = 360;
    const dark = p.dark;
    // The dust is the picture's own (seeded by it), so a picture drawn again has the same board.
    const r = k.penFor('chalk-ground').rnd;
    k.el('rect', { x: 0, y: 0, width: W, height: H, fill: p.paper, 'data-bg': '1' }, g);
    const gid = k.id('lit');
    const rg = k.el('radialGradient', { id: gid, cx: 0.45, cy: 0.4, r: 0.8 }, k.defs);
    k.el('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': dark ? 0.045 : 0.0 }, rg);
    k.el('stop', { offset: 1, 'stop-color': dark ? '#000' : '#5a6a85', 'stop-opacity': dark ? 0.22 : 0.07 }, rg);
    k.el('rect', { x: 0, y: 0, width: W, height: H, fill: `url(#${gid})`, 'data-bg': '1' }, g);
    const wipeCol = dark ? '#F3F0E6' : '#5A6A85';
    for (let i = 0; i < 6; i += 1) {
      const x = r() * W;
      const y = r() * H;
      const a = 40 + r() * 90;
      const b = (r() - 0.5) * 60;
      const d = `M${(x - a).toFixed(0)} ${(y + b).toFixed(0)}Q${x.toFixed(0)} ${(y - 22 - r() * 20).toFixed(0)} ${(x + a).toFixed(0)} ${(y - b).toFixed(0)}`;
      [44, 30, 17].forEach((wd) =>
        k.el(
          'path',
          {
            d,
            fill: 'none',
            stroke: wipeCol,
            'stroke-width': wd,
            'stroke-linecap': 'round',
            opacity: 0.021,
            'data-bg': '1',
          },
          g,
        ),
      );
    }
    k.el(
      'path',
      {
        d: dots(r, dark ? 150 : 40, W, H, 0.1, 0.6),
        fill: 'none',
        stroke: wipeCol,
        'stroke-width': 1.3,
        'stroke-linecap': 'round',
        opacity: dark ? 0.12 : 0.07,
        'data-bg': '1',
      },
      g,
    );
    k.el(
      'path',
      {
        d: dots(r, dark ? 40 : 14, W, H, 0.1, 0.4),
        fill: 'none',
        stroke: wipeCol,
        'stroke-width': 3,
        'stroke-linecap': 'round',
        opacity: dark ? 0.05 : 0.04,
        'data-bg': '1',
      },
      g,
    );
    // a chalk ledge shadow along the bottom edge
    const lg = k.el('linearGradient', { id: k.id('ledge'), x1: 0, y1: 0, x2: 0, y2: 1 }, k.defs);
    k.el('stop', { offset: 0, 'stop-color': '#000', 'stop-opacity': 0 }, lg);
    k.el('stop', { offset: 1, 'stop-color': '#000', 'stop-opacity': dark ? 0.2 : 0.05 }, lg);
    k.el('rect', { x: 0, y: H - 14, width: W, height: 14, fill: `url(#${k.id('ledge')})`, 'data-bg': '1' }, g);
  },
});
