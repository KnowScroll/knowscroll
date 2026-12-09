import { at, clamp, hash, rng } from '../util';
import type { AccentId, PartExtras, Palette, PictureStyle, Point } from '../types';
import { mixHex } from './colour';
import { defineStyle, memoPalette } from './style';

/**
 * "Paper cut-out" (round 6, #895). Shapes cut from coloured paper and laid on a board, like a collage. Reached pieces are muted
 * neutral papers with a hairline edge, a speck of fibre and a soft stacked-copy shadow under them (two offset copies, no blur).
 * The piece the paragraph is about is cut from the one accent paper and sits a little higher (its shadow grows). Pieces not
 * reached yet are pencilled "cut here" outlines on the board. Words are a friendly rounded sans, the figure is a paper doll with
 * brass fasteners, the highlight is a strip of washi tape stuck behind the label. The shadows are the style's `partExtras`.
 */
const SANS = '"Nunito", "Varela Round", "Avenir Next Rounded", "Trebuchet MS", system-ui, sans-serif';
const DISPLAY = '"Fredoka", "Nunito", "Avenir Next Rounded", system-ui, sans-serif';

type CutoutAccent = 'tomato' | 'teal' | 'indigo';

interface CutoutPalette extends Palette {
  readonly halo: string;
  /** The neutral papers reached pieces are cut from; text on them is `onInk`. The board is `paper`. */
  readonly pieces: readonly string[];
  readonly shadow: string;
  /** The opacity of the near and of the far copy of a shadow. */
  readonly shadowA: number;
  readonly shadowB: number;
  readonly warmPaper: string;
  readonly coolPaper: string;
  readonly edge: string;
  readonly pale: string;
  readonly fibreA: string;
  readonly fibreB: string;
  readonly boardA: string;
  readonly boardB: string;
  readonly tape: number;
}

type Scheme = Omit<
  CutoutPalette,
  'dark' | 'accent' | 'acc' | 'accText' | 'accLine' | 'onAcc' | 'edge' | 'pale' | 'accSee' | 'swipe'
>;

const LIGHT: Scheme = {
  paper: '#EADBBC',
  ink: '#2B2118',
  ink2: '#463A2A',
  faint: '#65553B',
  pencil: '#97845C',
  dot: '#DCCBA6',
  well: '#FAF3E0',
  rule: '#AE9869',
  onInk: '#FFF8E6',
  warm: '#9C3F0E',
  warmSee: '#E5A783',
  warmPaper: '#E5A783',
  cool: '#26579A',
  coolSee: '#A3BED8',
  coolPaper: '#A3BED8',
  pieces: ['#4C5B69', '#7A6853', '#586E5D', '#6A5667'],
  shadow: '#3A2808',
  shadowA: 0.2,
  shadowB: 0.11,
  halo: '#EADBBC',
  fibreA: 'rgba(255,255,255,0.16)',
  fibreB: 'rgba(30,18,0,0.13)',
  boardA: 'rgba(255,255,255,0.35)',
  boardB: 'rgba(90,60,10,0.16)',
  tape: 0.84,
};

const DARK: Scheme = {
  paper: '#2A241D',
  ink: '#F3EAD3',
  ink2: '#D8CDB4',
  faint: '#B3A68B',
  pencil: '#7A6D58',
  dot: '#352E25',
  well: '#41382C',
  rule: '#54493A',
  onInk: '#2A2218',
  warm: '#F2A06A',
  warmSee: '#9E5330',
  warmPaper: '#9E5330',
  cool: '#93B8EA',
  coolSee: '#44688F',
  coolPaper: '#44688F',
  pieces: ['#EDE2C8', '#CDD8C0', '#C6D2DC', '#E0CBB1'],
  shadow: '#000000',
  shadowA: 0.34,
  shadowB: 0.2,
  halo: '#2A241D',
  fibreA: 'rgba(255,255,255,0.2)',
  fibreB: 'rgba(60,40,10,0.16)',
  boardA: 'rgba(255,235,200,0.10)',
  boardB: 'rgba(0,0,0,0.18)',
  tape: 0.3,
};

type AccentColours = Pick<CutoutPalette, 'acc' | 'accText' | 'accLine' | 'onAcc' | 'edge' | 'pale'>;

const ACC: Record<CutoutAccent, Record<'light' | 'dark', AccentColours>> = {
  tomato: {
    light: {
      acc: '#CF3B22',
      accText: '#A52C17',
      accLine: '#CF3B22',
      onAcc: '#FFF8EE',
      edge: '#9E2A14',
      pale: '#F3C9BB',
    },
    dark: {
      acc: '#FF7A59',
      accText: '#FFA085',
      accLine: '#FF7A59',
      onAcc: '#2A1008',
      edge: '#C95232',
      pale: '#6A3426',
    },
  },
  teal: {
    light: {
      acc: '#0F766E',
      accText: '#0B5E57',
      accLine: '#0F766E',
      onAcc: '#F2FFFC',
      edge: '#0A544E',
      pale: '#BFDDD4',
    },
    dark: {
      acc: '#4FD1C0',
      accText: '#7FE3D5',
      accLine: '#4FD1C0',
      onAcc: '#06241F',
      edge: '#2E9A8C',
      pale: '#27564E',
    },
  },
  indigo: {
    light: {
      acc: '#3B4BB3',
      accText: '#2B3A97',
      accLine: '#3B4BB3',
      onAcc: '#F4F6FF',
      edge: '#26327F',
      pale: '#C9D0F0',
    },
    dark: {
      acc: '#8E9CFF',
      accText: '#B0BAFF',
      accLine: '#8E9CFF',
      onAcc: '#0E1233',
      edge: '#5C6BD0',
      pale: '#33396E',
    },
  },
};

const palette = memoPalette((dark: boolean, accent: AccentId): CutoutPalette => {
  const a: CutoutAccent = accent === 'teal' || accent === 'indigo' ? accent : 'tomato';
  const scheme = dark ? 'dark' : 'light';
  const colours = ACC[a][scheme];
  return {
    dark,
    accent: a,
    ...(dark ? DARK : LIGHT),
    ...colours,
    accSee: colours.pale,
    swipe: mixHex(dark ? DARK.paper : LIGHT.paper, colours.acc, dark ? 0.3 : 0.16),
  };
});

export const cutout: PictureStyle = defineStyle({
  id: 'cutout',
  name: 'Paper cut-out',
  short: 'Cut-out',
  blurb:
    'Shapes cut from coloured paper and laid on a kraft board: muted papers with soft shadows, the accent paper for the piece the paragraph is about, pencilled "cut here" lines for what is still to come, rounded lettering, a paper doll, a strip of tape behind the label.',
  suits: ['everyday', 'body', 'earth', 'society', 'psychology'],
  font: { hand: SANS, serif: DISPLAY },
  fonts: ['Nunito', 'Fredoka'],
  fontLoad: ['600 16px "Nunito"', '700 16px "Nunito"', '600 16px "Fredoka"', '700 16px "Fredoka"'],
  type: { weight: 600 },
  wobble: 1.15,
  accent: 'tomato',
  accents: ['tomato', 'teal', 'indigo'],
  palette,
  halo: 3.4,
  defs(k, defs) {
    const pal = palette(k.pal.dark, k.pal.accent);
    const r = rng('cutout-fibre');
    // A tile of tiny paper fibres, light and dark, laid over the pieces.
    const tile = (name: string, size: number, n: number, scale: number, ca: string, cb: string): void => {
      const p = k.el('pattern', { id: k.id(name), width: size, height: size, patternUnits: 'userSpaceOnUse' }, defs);
      for (let i = 0; i < n; i += 1) {
        const x = r() * size;
        const y = r() * size;
        const a = r() * Math.PI;
        const len = (2 + r() * 5) * scale;
        const bow = (r() - 0.5) * 3 * scale;
        const x2 = x + Math.cos(a) * len;
        const y2 = y + Math.sin(a) * len;
        k.el(
          'path',
          {
            d: `M${x.toFixed(1)} ${y.toFixed(1)}Q${((x + x2) / 2 + bow).toFixed(1)} ${((y + y2) / 2 - bow).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
            fill: 'none',
            stroke: i % 2 ? ca : cb,
            'stroke-width': 0.7,
            'stroke-linecap': 'round',
          },
          p,
        );
      }
    };
    tile('fibre', 40, 16, 1, pal.fibreA, pal.fibreB);
    tile('board', 160, 70, 1.1, pal.boardA, pal.boardB);
    // Washi stripes for the tape.
    const st = k.el(
      'pattern',
      { id: k.id('stripe'), width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(35)' },
      defs,
    );
    k.el(
      'path',
      { d: 'M0 3H6', stroke: pal.dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.55)', 'stroke-width': 2 },
      st,
    );
    // Board grain: stretched noise, only ever on the static ground.
    const f = k.el(
      'filter',
      { id: k.id('grain'), x: 0, y: 0, width: 1, height: 1, 'color-interpolation-filters': 'sRGB' },
      defs,
    );
    k.el('feTurbulence', { type: 'fractalNoise', baseFrequency: '0.011 0.03', numOctaves: 4, seed: 7, result: 'n' }, f);
    k.el(
      'feColorMatrix',
      {
        in: 'n',
        type: 'matrix',
        values: pal.dark
          ? '0 0 0 0 1  0 0 0 0 0.93  0 0 0 0 0.8  1.1 0 0 0 -0.52'
          : '0 0 0 0 0.35  0 0 0 0 0.22  0 0 0 0 0.05  1.1 0 0 0 -0.5',
      },
      f,
    );
  },
  // The soft shadow under every part: two offset copies of its own outline. The accent piece sits higher, so its shadow grows.
  partExtras(k, part, opt): PartExtras {
    const pal = palette(k.pal.dark, k.pal.accent);
    const line = part.kind === 'line';
    const w = opt.width ?? (line ? 3 : 2.2);
    const copy = (a: number): { e: SVGPathElement; a: number } => {
      const base = { d: part.d, opacity: 0, 'pointer-events': 'none' };
      const e = line
        ? k.el('path', {
            ...base,
            fill: 'none',
            stroke: pal.shadow,
            'stroke-width': w + 0.4,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            pathLength: 1,
            'stroke-dasharray': '1 1',
          })
        : k.el('path', {
            ...base,
            fill: pal.shadow,
            stroke: pal.shadow,
            'stroke-width': 1,
            'stroke-linejoin': 'round',
          });
      part.g.insertBefore(e, part.g.firstChild);
      return { e, a };
    };
    const far = copy(pal.shadowB);
    const near = copy(pal.shadowA);
    // the arrow head of a line has its own shadow, beside each copy
    const heads = opt.head
      ? [far, near].map((s) => {
          const e = k.el('path', {
            d: opt.head,
            fill: 'none',
            stroke: pal.shadow,
            'stroke-width': w + 0.4,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            opacity: 0,
          });
          part.g.insertBefore(e, s.e.nextSibling);
          return { e, a: s.a, far: s === far };
        })
      : [];
    let last = '';
    return {
      set(level, focus) {
        const lv = clamp(level);
        const fo = clamp(focus);
        const key = `${lv.toFixed(3)}|${fo.toFixed(2)}`;
        if (key === last) return;
        last = key;
        const lift = 1 + 0.75 * fo;
        for (const [s, off] of [
          [far, 3.2],
          [near, 1.6],
        ] as const) {
          s.e.setAttribute('transform', `translate(${(off * lift).toFixed(2)} ${(off * 1.25 * lift).toFixed(2)})`);
          if (line) {
            s.e.setAttribute('stroke-dashoffset', (1 - lv).toFixed(4));
            s.e.setAttribute('opacity', String(lv > 0 ? s.a : 0));
          } else s.e.setAttribute('opacity', (s.a * lv * (1 + 0.5 * fo)).toFixed(3));
        }
        heads.forEach((h) => {
          const off = h.far ? 3.2 : 1.6;
          h.e.setAttribute('transform', `translate(${(off * lift).toFixed(2)} ${(off * 1.25 * lift).toFixed(2)})`);
          h.e.setAttribute('opacity', (h.a * clamp((lv - 0.85) / 0.15)).toFixed(3));
        });
      },
    };
  },
  part(pal, o, c) {
    const p = palette(pal.dark, pal.accent);
    const piece = at(p.pieces, hash(String(c.id)) % p.pieces.length);
    const edgeOf = (col: string): string => mixHex(col, pal.dark ? '#5A4630' : '#000000', pal.dark ? 0.28 : 0.3);
    const ghost = { stroke: pal.pencil, width: c.line ? 1.8 : 1.7, dash: '5 3.5', opacity: 1 };
    if (c.line)
      return {
        ghost,
        stroke: c.tone ? pal[c.tone] : piece,
        width: c.w,
        accStroke: pal.acc,
        accWidth: c.w + 0.6,
        glow: null,
      };
    const explicit = o.fill !== undefined && o.fill !== 'light';
    // translucent bands behind bars become pale papers
    const band = explicit && /^rgba/.test(o.fill ?? '');
    const sheet = c.light || (explicit && !band && !c.tone);
    let fill: string;
    let edge: string;
    if (c.tone) {
      fill = c.tone === 'warm' ? p.warmPaper : p.coolPaper;
      edge = edgeOf(fill);
    } else if (band) {
      fill = mixHex(pal.paper, piece, pal.dark ? 0.5 : 0.42);
      edge = edgeOf(fill);
    } else if (sheet) {
      fill = explicit ? (o.fill ?? pal.well) : pal.well;
      edge = pal.rule;
    } else {
      fill = piece;
      edge = edgeOf(piece);
    }
    return {
      ghost,
      fill,
      stroke: edge,
      width: 1.1,
      hatch: `url(#${c.k.id('fibre')})`,
      accFill: o.accFill ?? (c.light ? p.pale : pal.acc),
      accStroke: p.edge,
      accWidth: 1.1,
      accHatch: `url(#${c.k.id('fibre')})`,
    };
  },
  // A strip of washi tape stuck across the label: cut ends, a faint stripe, a small shadow. It rolls out left to right.
  swipe(k, box, o) {
    const pal = palette(k.pal.dark, k.pal.accent);
    const r = k.penFor(`tape${box.x.toFixed(0)}:${box.y.toFixed(0)}`).rnd;
    const x0 = Math.max(2, box.x - 6);
    const x1 = Math.min(358, box.x + box.width + 6);
    const y0 = box.y + box.height * 0.04;
    const y1 = box.y + box.height * 1.0;
    const teeth = (x: number, dir: number): string => {
      let s = '';
      const n = Math.max(3, Math.round((y1 - y0) / 4));
      for (let i = 1; i <= n; i += 1) {
        const yy = y0 + ((y1 - y0) * i) / n;
        const xo = i % 2 ? 2.4 : 0;
        s += `L${(x + dir * xo + (r() - 0.5) * 0.6).toFixed(1)} ${yy.toFixed(1)}`;
      }
      return s;
    };
    const d = `M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${(y0 - 0.8 + r() * 1.6).toFixed(1)}${teeth(x1, -1)}L${x0.toFixed(1)} ${y1.toFixed(1)}Z`;
    const cid = k.clipId();
    const cp = k.el('clipPath', { id: cid }, k.defs);
    const cr = k.el('rect', { x: x0 - 4, y: y0 - 6, width: 0, height: y1 - y0 + 14 }, cp);
    const g = k.el(
      'g',
      {
        'clip-path': `url(#${cid})`,
        'data-swipe': '1',
        transform: `rotate(-0.8 ${((x0 + x1) / 2).toFixed(1)} ${((y0 + y1) / 2).toFixed(1)})`,
      },
      k.layer(o.layer ?? 'back'),
    );
    k.el('path', { d, fill: pal.shadow, opacity: pal.dark ? 0.3 : 0.16, transform: 'translate(1.4 1.8)' }, g);
    const tape = o.color ?? mixHex(pal.dark ? pal.paper : '#FFFFFF', pal.acc, pal.dark ? 0.2 : 0.17);
    k.el('path', { d, fill: tape, opacity: pal.dark ? 1 : 0.96 }, g);
    k.el('path', { d, fill: `url(#${k.id('stripe')})`, opacity: 0.8 }, g);
    let last = -1;
    return {
      el: g,
      set(value) {
        const v = clamp(value);
        if (Math.abs(v - last) < 1e-3) return;
        last = v;
        cr.setAttribute('width', ((x1 - x0 + 8) * v).toFixed(1));
      },
    };
  },
  // A paper doll: a dress-shaped body, a round head and strip limbs, all one colour, with brass fasteners at the joints.
  figure(k, x, feetY, h, pose, o) {
    const pal = palette(k.pal.dark, k.pal.accent);
    const g = k.el('g', { 'data-figure': pose }, k.layer(o.layer ?? 'shapes'));
    const f = o.facing === -1 ? -1 : 1;
    const col = o.tone === 'acc' ? pal.acc : (pal.pieces[0] ?? pal.ink);
    const X = (dx: number): number => x + dx * f * h;
    const Y = (dy: number): number => feetY - dy * h;
    const p = k.penFor(`doll${x.toFixed(0)}`);
    const lw = h * 0.075;
    const aw = h * 0.055;
    type DollPart = { readonly d: string; readonly w: number | null };
    const parts: DollPart[] = [];
    parts.push({
      d: p.poly(
        [
          [X(-0.115), Y(0.74)],
          [X(0.115), Y(0.74)],
          [X(0.17), Y(0.33)],
          [X(-0.17), Y(0.33)],
        ],
        true,
        0.6,
      ),
      w: null,
    });
    parts.push({ d: p.circle(X(0.005), Y(0.865), h * 0.105, 0.5), w: null });
    const hip: readonly [Point, Point] = [
      [X(-0.06), Y(0.34)],
      [X(0.06), Y(0.34)],
    ];
    const legs: readonly (readonly Point[])[] =
      pose === 'walk'
        ? [
            [hip[0], [X(-0.12), Y(0.17)], [X(-0.2), Y(0.01)]],
            [hip[1], [X(0.1), Y(0.17)], [X(0.2), Y(0.01)]],
          ]
        : [
            [hip[0], [X(-0.065), Y(0.17)], [X(-0.075), Y(0.01)]],
            [hip[1], [X(0.065), Y(0.17)], [X(0.075), Y(0.01)]],
          ];
    legs.forEach((l) => parts.push({ d: p.curve(l, 0.3), w: lw }));
    const back: Point[] = [
      [X(-0.1), Y(0.7)],
      [X(-0.16), Y(0.57)],
      [X(-0.18), Y(0.46)],
    ];
    let front: Point[];
    if (pose === 'point')
      front = [
        [X(0.1), Y(0.7)],
        [X(0.25), Y(0.72)],
        [X(0.4), Y(0.75)],
      ];
    else if (pose === 'wave')
      front = [
        [X(0.1), Y(0.7)],
        [X(0.2), Y(0.84)],
        [X(0.22), Y(0.99)],
      ];
    else if (pose === 'think')
      front = [
        [X(0.1), Y(0.69)],
        [X(0.17), Y(0.6)],
        [X(0.07), Y(0.77)],
      ];
    else if (pose === 'walk')
      front = [
        [X(0.1), Y(0.7)],
        [X(0.19), Y(0.6)],
        [X(0.25), Y(0.5)],
      ];
    else
      front = [
        [X(0.1), Y(0.7)],
        [X(0.16), Y(0.57)],
        [X(0.18), Y(0.46)],
      ];
    const bk: Point[] =
      pose === 'walk'
        ? [
            [X(-0.1), Y(0.7)],
            [X(-0.19), Y(0.6)],
            [X(-0.23), Y(0.5)],
          ]
        : back;
    [bk, front].forEach((a) => parts.push({ d: p.curve(a, 0.3), w: aw }));
    const draw = (parent: Element, fill: string, extra?: Record<string, string>): void => {
      parts.forEach(({ d, w }) =>
        k.el(
          'path',
          w === null
            ? { d, fill, stroke: fill, 'stroke-width': 1.2, 'stroke-linejoin': 'round', ...extra }
            : {
                d,
                fill: 'none',
                stroke: fill,
                'stroke-width': w.toFixed(1),
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
                ...extra,
              },
          parent,
        ),
      );
    };
    const sA = k.el(
      'g',
      { opacity: pal.shadowB, transform: `translate(${(h * 0.028).toFixed(1)} ${(h * 0.036).toFixed(1)})` },
      g,
    );
    draw(sA, pal.shadow);
    const sB = k.el(
      'g',
      { opacity: pal.shadowA, transform: `translate(${(h * 0.014).toFixed(1)} ${(h * 0.018).toFixed(1)})` },
      g,
    );
    draw(sB, pal.shadow);
    const body = k.el('g', {}, g);
    draw(body, col);
    draw(k.el('g', { fill: `url(#${k.id('fibre')})`, opacity: 1 }, g), `url(#${k.id('fibre')})`, { 'data-fibre': '1' });
    // Brass fasteners at the shoulders and hips.
    const brad = pal.dark ? '#B98B3C' : '#D8B25A';
    const fasteners: Point[] = [[X(-0.1), Y(0.7)], [X(0.1), Y(0.7)], hip[0], hip[1]];
    fasteners.forEach(([bx, by]) => {
      k.el(
        'circle',
        {
          cx: bx.toFixed(1),
          cy: by.toFixed(1),
          r: Math.max(1.3, h * 0.016).toFixed(1),
          fill: brad,
          stroke: 'rgba(0,0,0,0.35)',
          'stroke-width': 0.5,
        },
        g,
      );
    });
    return g;
  },
  // The board: kraft card with grain and loose fibres. Static, so a filter is fine here.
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
        filter: `url(#${k.id('grain')})`,
        opacity: pal.dark ? 0.35 : 0.3,
        'data-bg': '1',
      },
      g,
    );
    k.el('rect', { x: 0, y: 0, width: 360, height: H, fill: `url(#${k.id('board')})`, 'data-bg': '1' }, g);
  },
});
