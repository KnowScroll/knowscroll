import { at, clamp, ease, f1, lerp, ramp, rng } from './util';
import type {
  Box,
  FollowItem,
  FollowState,
  FigureOptions,
  HandPen,
  Label,
  LayerName,
  Part,
  PartContext,
  PartExtras,
  PartLook,
  PartOptions,
  Pen,
  PenOptions,
  Point,
  Pose,
  Side,
  Swipe,
  SwipeOptions,
  TextOptions,
  ToneName,
} from './types';

/**
 * The style-aware pen of the picture styles (a TypeScript port of the round-6 prototype's `kit.js`; same numbers, same
 * seeds, so the same picture looks the same). Every drawer draws with the same calls; the style decides the fonts,
 * colours, line wobble, how a shape is filled and revealed, the ground, the highlight and the figure.
 *
 *   startPen(svg, { style, dark, accent, seed, textScale })
 *   k.pal                 colours for the style, scheme and accent (`Palette`)
 *   k.style               the style; k.id(name) gives an id unique to this svg (for defs)
 *   k.layer(name)         <g> layers in paint order: ground, back, shapes, lines, labels, top
 *   k.pen / k.penFor(id)  seeded paths drawn with the style's wobble: line, poly, rect, circle, ellipse, arc, curve, blob, arrow
 *   k.part(id, o)         a shape with three looks: not reached, reached, accent (what the paragraph is about);
 *                         o.kind 'fill' | 'line', o.fill 'light' for a big shape, o.tone 'warm' | 'cool', o.width, o.head.
 *                         part.set(level, focus) glides between them.
 *   k.text(where, s, o)   a label in the style's lettering with a paper halo, wrapped to o.maxW; label.tone(name)
 *   k.measure(s, size, o) the width of s in the style's lettering
 *   k.swipe(box)          the style's highlight behind a label; swipe.set(0..1)
 *   k.place(label, box, sides, gap)   puts a label beside a box where it hits no other label or shape and stays inside
 *   k.block(box) / k.blockPart(part)  adds an obstacle for later labels
 *   k.figure(x, feetY, h, pose, o)    the style's person: stand | point | walk | think | wave
 *   k.finish(H)           sets the viewBox to 0 0 360 H (H clamped to 220..360) and lays the style's ground
 *   k.label / k.follow    a label beside its piece, and the standard way to follow the reader through a list of items
 *   k.audit()             geometry self-check
 *
 * Left out on purpose: the prototype's touch targets and idle animation (`drag`, `tap`, `animate`), which belong to the
 * live-code pictures of a later slice.
 *
 * `textScale` (the reader's text size, 1 or more) multiplies every label size the pen writes or measures. The audit says
 * whether the scaled drawing still fits; the host falls back to today's renderer when it does not.
 *
 * **The pen measures at plate scale.** A browser lays out SVG text at the scale the svg is shown at: it rounds a face's
 * ascent and descent at the scaled pixel size, so `getBBox` of the same label differs by up to a unit or so from one scale
 * to another (more at small scales). Boxes measured while placing labels and boxes measured by the audit must be the same
 * boxes, so while a drawing is made the svg is kept at one CSS px per plate unit (`width: 360px; height: Hpx`, following
 * `finish`), whatever size the host will show it at; the host sizes it for the screen afterwards. Placement that depends
 * on the real box of a label (a line set under another) leaves a little air besides, since the drawing is shown at the
 * reader's scale, where the same boxes can differ by a fraction of a unit.
 */

const NS = 'http://www.w3.org/2000/svg';

type Attrs = Record<string, string | number | null | undefined>;

/** Creates an SVG element with attributes (null and undefined are left off) and appends it to `parent`. */
export function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Attrs,
  parent?: Element | null,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  if (attrs)
    for (const key of Object.keys(attrs)) {
      const value = attrs[key];
      if (value !== undefined && value !== null) node.setAttribute(key, String(value));
    }
  if (parent) parent.appendChild(node);
  return node;
}

// ------------------------------------------------------------------------------------------------------------- the pen

/** A smooth path through points (Catmull-Rom as cubic Beziers), closed or open. */
export function catmull(pts: readonly Point[], closed: boolean): string {
  const n = pts.length;
  if (n < 2) return '';
  const P = (i: number): Point => (closed ? at(pts, (i + n) % n) : at(pts, Math.max(0, Math.min(n - 1, i))));
  const first = at(pts, 0);
  let d = `M${f1(first[0])} ${f1(first[1])}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i += 1) {
    const p0 = P(i - 1);
    const p1 = P(i);
    const p2 = P(i + 1);
    const p3 = P(i + 2);
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(
      p2[1] - (p3[1] - p1[1]) / 6,
    )} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return closed ? d + 'Z' : d;
}

/** The seeded hand: every path it draws wobbles by `wob` times the call's own amplitude. */
export function handPen(seed: string | number, wob = 1): HandPen {
  const r = rng(seed);
  const j = (a: number): number => (r() - 0.5) * 2 * a * wob;
  const line = (x1: number, y1: number, x2: number, y2: number, amp = 1): string => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L;
    const ny = dx / L;
    const bow = j(Math.min(2.4, L * 0.02 + 0.4) * amp);
    return `M${f1(x1 + j(0.6 * amp))} ${f1(y1 + j(0.6 * amp))}Q${f1((x1 + x2) / 2 + nx * bow)} ${f1(
      (y1 + y2) / 2 + ny * bow,
    )} ${f1(x2 + j(0.6 * amp))} ${f1(y2 + j(0.6 * amp))}`;
  };
  // A wobbly closed outline through points (corners kept roughly where they are).
  const shake = (pts: readonly Point[], amp: number): Point[] => pts.map(([x, y]): Point => [x + j(amp), y + j(amp)]);
  const poly = (pts: readonly Point[], closed = false, amp = 1): string => {
    if (!closed)
      return pts
        .slice(1)
        .map((p, i) => {
          const from = at(pts, i);
          return line(from[0], from[1], p[0], p[1], amp);
        })
        .join('');
    // Closed: densify each edge so the shape stays straight-ish but hand-drawn.
    const dense: Point[] = [];
    pts.forEach((p, i) => {
      const q = at(pts, (i + 1) % pts.length);
      const n = Math.max(2, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 26));
      for (let k = 0; k < n; k += 1) dense.push([lerp(p[0], q[0], k / n), lerp(p[1], q[1], k / n)]);
    });
    return catmull(shake(dense, 0.7 * amp), true);
  };
  const rect = (x: number, y: number, w: number, h: number, radius = 6, amp = 1): string => {
    const rad = Math.min(radius, w / 2, h / 2);
    const pts: Point[] = [];
    const corner = (cx: number, cy: number, a0: number): void => {
      for (let k = 0; k <= 2; k += 1) {
        const a = a0 + ((k / 2) * Math.PI) / 2;
        pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
      }
    };
    const edge = (x1: number, y1: number, x2: number, y2: number): void => {
      const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / 30));
      for (let k = 1; k < n; k += 1) pts.push([lerp(x1, x2, k / n), lerp(y1, y2, k / n)]);
    };
    corner(x + w - rad, y + rad, -Math.PI / 2);
    edge(x + w, y + rad, x + w, y + h - rad);
    corner(x + w - rad, y + h - rad, 0);
    edge(x + w - rad, y + h, x + rad, y + h);
    corner(x + rad, y + h - rad, Math.PI / 2);
    edge(x, y + h - rad, x, y + rad);
    corner(x + rad, y + rad, Math.PI);
    edge(x + rad, y, x + w - rad, y);
    return catmull(shake(pts, 0.6 * amp), true);
  };
  const ellipse = (cx: number, cy: number, rx: number, ry: number, amp = 1): string => {
    const n = Math.max(12, Math.round((rx + ry) / 4));
    const off = r() * 6.28;
    const pts: Point[] = [];
    // At most about 1.6 units of wobble, so a big orbit stays an ellipse.
    const wv = Math.min(0.025, 1.6 / Math.max(rx, ry, 1));
    for (let k = 0; k < n; k += 1) {
      const a = off + (k / n) * Math.PI * 2;
      const s = 1 + j(wv * amp);
      pts.push([cx + Math.cos(a) * rx * s, cy + Math.sin(a) * ry * s]);
    }
    return catmull(pts, true);
  };
  const circle = (cx: number, cy: number, rad: number, amp = 1): string => ellipse(cx, cy, rad, rad, amp);
  const arc = (cx: number, cy: number, rad: number, a0: number, a1: number, amp = 1): string => {
    const n = Math.max(4, Math.round((Math.abs(a1 - a0) * rad) / 14));
    const pts: Point[] = [];
    for (let k = 0; k <= n; k += 1) {
      const a = lerp(a0, a1, k / n);
      const s = k === 0 || k === n ? 1 : 1 + j(Math.min(0.02, 1.4 / Math.max(rad, 1)) * amp);
      pts.push([cx + Math.cos(a) * rad * s, cy + Math.sin(a) * rad * s]);
    }
    return catmull(pts, false);
  };
  const curve = (pts: readonly Point[], amp = 1): string =>
    catmull(
      pts.map((p, i): Point => (i === 0 || i === pts.length - 1 ? p : [p[0] + j(0.5 * amp), p[1] + j(0.5 * amp)])),
      false,
    );
  const blob = (cx: number, cy: number, rx: number, ry: number, lumpy = 0.08): string => {
    const n = 9;
    const off = r() * 6.28;
    const pts: Point[] = [];
    for (let k = 0; k < n; k += 1) {
      const a = off + (k / n) * Math.PI * 2;
      const s = 1 + j(lumpy);
      pts.push([cx + Math.cos(a) * rx * s, cy + Math.sin(a) * ry * s]);
    }
    return catmull(pts, true);
  };
  // An arrow along points: { shaft, head } path strings; the head is a hand-drawn open V at the last point.
  const arrow = (
    pts: readonly Point[],
    o: { readonly head?: number } = {},
  ): { shaft: string; head: string; angle: number } => {
    const size = o.head ?? 9;
    const a = at(pts, pts.length - 2);
    const b = at(pts, pts.length - 1);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const spread = 0.5;
    const h1: Point = [b[0] - Math.cos(ang - spread) * size, b[1] - Math.sin(ang - spread) * size];
    const h2: Point = [b[0] - Math.cos(ang + spread) * size, b[1] - Math.sin(ang + spread) * size];
    const shaft = pts.length === 2 ? line(a[0], a[1], b[0], b[1]) : curve(pts);
    const head = `M${f1(h1[0] + j(0.4))} ${f1(h1[1] + j(0.4))}L${f1(b[0])} ${f1(b[1])}L${f1(h2[0] + j(0.4))} ${f1(
      h2[1] + j(0.4),
    )}`;
    return { shaft, head, angle: ang };
  };
  return { line, poly, rect, circle, ellipse, arc, curve, blob, arrow, rnd: r };
}

// ------------------------------------------------------------------------------------------ what the reader has reached
/** Items reached as a continuous number, for a program given a state object (`follow`). `upTo` undefined shows all. */
export function reached(state: FollowState | null | undefined, total: number): number {
  if (!state || state.upTo === undefined || state.upTo === null) return total;
  const a = Math.min(total, state.upTo);
  const b = state.upToNext === undefined || state.upToNext === null ? total : Math.min(total, state.upToNext);
  return state.reduced ? a : lerp(a, b, ease(clamp(state.t ?? 0)));
}

// --------------------------------------------------------------------------------------------------- the default part
/**
 * The default look of a part (round 5): dotted pencil ghost, solid ink, accent fill; big shapes pale with an ink
 * outline; warm and cool see-through with a solid line. A style's `part` returns only what it changes.
 */
export function basePart(pal: ReturnType<Pen['style']['palette']>, o: PartOptions, c: PartContext): PartLook {
  return {
    ghost: { stroke: pal.pencil, width: c.line ? 2.2 : 2, dash: '0.1 6', opacity: 1 },
    fill: c.line
      ? 'none'
      : c.tone
        ? pal[`${c.tone}See`]
        : c.light
          ? pal.well
          : o.fill && o.fill !== 'light'
            ? o.fill
            : pal.ink,
    stroke: c.tone ? pal[c.tone] : pal.ink,
    width: c.w,
    accFill: c.line ? 'none' : (o.accFill ?? (c.light ? pal.accSee : pal.acc)),
    accStroke: c.line ? pal.accLine : pal.accent === 'marker' ? pal.ink : pal.acc,
    accWidth: c.line ? c.w + 0.6 : c.w,
    hatch: null,
    accHatch: null,
    filter: null,
    reveal: 'fade',
    double: 0,
    glow: c.line ? pal.swipe : null,
  };
}

// ----------------------------------------------------------------------------------------------- a drawing context
let UID = 0;

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** Keeps the svg at one CSS px per plate unit, so text is measured at the same scale whenever it is (see the header). */
function plateSize(svg: SVGSVGElement, width: number, height: number): void {
  svg.style.width = `${width}px`;
  svg.style.height = `${height}px`;
}

interface Obstacle extends Box {
  readonly own: string | undefined;
}

export function startPen(svg: SVGSVGElement, o: PenOptions): Pen {
  UID += 1;
  const uid = UID;
  const W = 360;
  let H = o.H ?? 300;
  const S = o.style;
  const acc = o.accent !== undefined && S.accents.includes(o.accent) ? o.accent : S.accent;
  const pal = S.palette(o.dark, acc);
  const seed = o.seed || 'ks';
  const wob = S.wobble;
  const ts = Math.max(1, o.textScale ?? 1);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  plateSize(svg, W, H);
  svg.setAttribute('font-family', S.font.hand);
  // Text scales exactly with the drawing: without hinting, a label measured at one px per unit keeps its proportions at the
  // reader's scale on every system (Linux Chromium hints at the shown size and pushed a note past the plate at 1.5x, #902).
  svg.setAttribute('text-rendering', 'geometricPrecision');
  svg.setAttribute('data-style', S.id);
  const defs = el('defs', {}, svg);
  const layers: Record<LayerName, SVGGElement> = {
    ground: el('g', { 'data-layer': 'ground' }, svg),
    back: el('g', { 'data-layer': 'back' }, svg),
    shapes: el('g', { 'data-layer': 'shapes' }, svg),
    lines: el('g', { 'data-layer': 'lines' }, svg),
    labels: el('g', { 'data-layer': 'labels' }, svg),
    top: el('g', { 'data-layer': 'top' }, svg),
  };
  layers.ground.setAttribute('aria-hidden', 'true');
  const layer = (name: LayerName): SVGGElement => layers[name];
  const where = (w: LayerName | Element | null | undefined): Element =>
    typeof w === 'string' ? layer(w) : (w ?? layers.shapes);
  const obstacles: Obstacle[] = [];
  let swipes = 0;
  const id = (name: string): string => `k${uid}-${name}`;

  // Everything below is read through `k`, so a style hook can use the pen it is given.
  const k: Pen = {
    W,
    get H() {
      return H;
    },
    uid,
    ts,
    pal,
    font: S.font,
    style: S,
    svg,
    defs,
    pen: handPen(seed, wob),
    penFor: (pid) => handPen(`${seed}:${pid}`, wob),
    layer,
    id,
    part: (pid, opt) => makePart(pid, opt),
    measure: (text, size, opt) => measure(text, size, opt),
    text: (w, str, opt) => makeText(w, str, opt),
    el,
    swipe: (box, opt) => makeSwipe(box, opt),
    clipId: () => {
      swipes += 1;
      return id(`c${swipes}`);
    },
    block: (b, own) => {
      obstacles.push({ x: b.x, y: b.y, width: b.width, height: b.height, own });
    },
    blockPart: (part, pad) => blockPart(part, pad),
    place: (lab, target, sides, gap, own, po) => place(lab, target, sides, gap, own, po),
    figure: (x, feetY, h, pose, fo) => makeFigure(x, feetY, h, pose, fo),
    finish: (h) => finish(h),
    partById: (pid) => allParts.find((p) => p.id === pid),
    emphasise: (pid) => {
      const part = pid === undefined ? undefined : allParts.find((p) => p.id === pid);
      if (part) part.set(part.level(), 1);
    },
    label: (target, str, opt) => makeLabel(target, str, opt),
    follow: (state, items) => follow(state, items),
    audit: (scale) => audit(scale),
  };
  const cap = { 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };

  const allParts: Part[] = [];

  function makePart(pid: string, opt: PartOptions): Part {
    const line = opt.kind === 'line';
    const g = el('g', { 'data-part': pid }, where(opt.layer ?? (line ? 'lines' : 'shapes')));
    const w = opt.width ?? (line ? 3 : 2.2);
    const tone = opt.tone === 'warm' || opt.tone === 'cool' ? opt.tone : null;
    const c: PartContext = { line, light: opt.fill === 'light', tone, w, id: pid, k };
    const base = basePart(pal, opt, c);
    const L: PartLook = S.part ? { ...base, ...(S.part(pal, opt, c, base) ?? {}) } : base;
    const d = opt.d;
    const ghost = el(
      'path',
      {
        d,
        fill: 'none',
        stroke: L.ghost.stroke,
        'stroke-width': L.ghost.width,
        'stroke-dasharray': L.ghost.dash,
        ...cap,
        'data-ob': '1',
      },
      g,
    );
    let glow: SVGPathElement | null = null;
    let inkFill: SVGPathElement | null = null;
    let inkHatch: SVGPathElement | null = null;
    let inkDouble: SVGPathElement | null = null;
    let ink: SVGGraphicsElement;
    let accEl: SVGGraphicsElement;
    let inkLine: SVGPathElement;
    let accLine: SVGPathElement;
    const dash = (e: SVGElement): void => {
      e.setAttribute('pathLength', '1');
      e.setAttribute('stroke-dasharray', '1 1');
    };
    const dbl = (parent: Element, wd: number): SVGPathElement =>
      el(
        'path',
        {
          d,
          fill: 'none',
          stroke: L.stroke,
          'stroke-width': f1(wd),
          ...cap,
          transform: `translate(${L.double} ${f1(L.double * 0.6)})`,
          opacity: 0.75,
        },
        parent,
      );
    if (line) {
      if (L.glow) glow = el('path', { d, fill: 'none', stroke: L.glow, 'stroke-width': w + 9, ...cap, opacity: 0 }, g);
      if (L.double) {
        inkDouble = dbl(g, L.width * 0.55);
        dash(inkDouble);
      }
      inkLine = el(
        'path',
        { d, fill: 'none', stroke: L.stroke, 'stroke-width': L.width, ...cap, 'data-ob': '1', filter: L.filter },
        g,
      );
      ink = inkLine;
      dash(inkLine);
      accLine = el(
        'path',
        { d, fill: 'none', stroke: L.accStroke, 'stroke-width': L.accWidth, ...cap, opacity: 0, 'data-ob': '1' },
        g,
      );
      accEl = accLine;
      dash(accLine);
    } else {
      ink = el('g', { 'data-ink': '' }, g);
      inkFill = el('path', { d, fill: L.fill, stroke: 'none', 'data-ob': '1' }, ink);
      if (L.hatch) inkHatch = el('path', { d, fill: L.hatch, stroke: 'none' }, ink);
      if (L.double) {
        inkDouble = dbl(ink, L.width * 0.55);
        if (L.reveal === 'draw') dash(inkDouble);
      }
      inkLine = el(
        'path',
        { d, fill: 'none', stroke: L.stroke, 'stroke-width': L.width, ...cap, 'data-ob': '1', filter: L.filter },
        ink,
      );
      if (L.reveal === 'draw') dash(inkLine);
      accEl = el('g', { 'data-acc': '', opacity: 0 }, g);
      el('path', { d, fill: L.accFill, stroke: 'none', 'data-ob': '1' }, accEl);
      if (L.accHatch) el('path', { d, fill: L.accHatch, stroke: 'none' }, accEl);
      accLine = el(
        'path',
        {
          d,
          fill: 'none',
          stroke: L.accStroke,
          'stroke-width': L.accWidth,
          ...cap,
          'data-ob': '1',
          filter: L.filter,
        },
        accEl,
      );
    }
    let hInk: SVGPathElement | null = null;
    let hAcc: SVGPathElement | null = null;
    if (opt.head) {
      hInk = el(
        'path',
        { d: opt.head, fill: 'none', stroke: L.stroke, 'stroke-width': L.width, ...cap, opacity: 0 },
        g,
      );
      hAcc = el(
        'path',
        { d: opt.head, fill: 'none', stroke: L.accStroke, 'stroke-width': L.accWidth, ...cap, opacity: 0 },
        g,
      );
    }
    let last = '';
    let shown = 0;
    let extras: PartExtras | null = null;
    const part: Part = {
      id: pid,
      g,
      ghost,
      ink,
      acc: accEl,
      kind: line ? 'line' : 'fill',
      d,
      look: L,
      set(rawLevel, rawFocus = 0) {
        const level = clamp(rawLevel);
        shown = level;
        const focus = clamp(rawFocus) * level;
        const key = `${level.toFixed(3)}|${focus.toFixed(3)}`;
        if (key === last) return;
        last = key;
        ghost.setAttribute('opacity', ((1 - level) * L.ghost.opacity).toFixed(3));
        if (line) {
          const off = (1 - level).toFixed(4);
          inkLine.setAttribute('stroke-dashoffset', off);
          accLine.setAttribute('stroke-dashoffset', off);
          if (inkDouble) {
            inkDouble.setAttribute('stroke-dashoffset', off);
            inkDouble.setAttribute('opacity', String(level > 0 ? 0.75 : 0));
          }
          inkLine.setAttribute('opacity', level > 0 ? '1' : '0');
          accLine.setAttribute('opacity', focus.toFixed(3));
          if (glow) glow.setAttribute('opacity', (focus * level).toFixed(3));
        } else if (L.reveal === 'draw') {
          ink.setAttribute('opacity', level > 0 ? '1' : '0');
          const fa = ramp(level, 0.35, 1).toFixed(3);
          if (inkFill) inkFill.setAttribute('opacity', fa);
          if (inkHatch) inkHatch.setAttribute('opacity', fa);
          inkLine.setAttribute('stroke-dashoffset', (1 - ramp(level, 0, 0.8)).toFixed(4));
          if (inkDouble) inkDouble.setAttribute('stroke-dashoffset', (1 - ramp(level, 0.2, 1)).toFixed(4));
          accEl.setAttribute('opacity', focus.toFixed(3));
        } else {
          ink.setAttribute('opacity', level.toFixed(3));
          accEl.setAttribute('opacity', focus.toFixed(3));
        }
        if (hInk && hAcc) {
          hInk.setAttribute('opacity', ramp(level, 0.85, 1).toFixed(3));
          hAcc.setAttribute('opacity', (ramp(level, 0.85, 1) * focus).toFixed(3));
        }
        if (extras) extras.set(level, focus);
      },
      level: () => shown,
      bbox() {
        const b = inkLine.getBBox();
        return { x: b.x, y: b.y, width: b.width, height: b.height };
      },
    };
    // The style's extras (a shadow, a second wash) are added once the part's own shapes are there, and follow it from its first set.
    if (S.partExtras) extras = S.partExtras(k, part, opt);
    part.set(opt.level ?? 0, 0);
    allParts.push(part);
    return part;
  }

  // ------------------------------------------------------------------------------------------------------- lettering
  // The style may set capitals, letter spacing, weight and italic.
  const T = S.type;
  const caseOf = (s: string): string => (T.upper ? s.toUpperCase() : s);
  const letter = (t: SVGTextElement, size: number, o2?: Pick<TextOptions, 'font' | 'serif' | 'weight'>): void => {
    t.setAttribute('font-family', o2 && (o2.font === 'serif' || o2.serif) ? S.font.serif : S.font.hand);
    t.setAttribute('font-weight', String((o2 && o2.weight) || T.weight));
    if (T.italic) t.setAttribute('font-style', 'italic');
    if (T.spacing) t.setAttribute('letter-spacing', String(f1(T.spacing * size)));
    else t.removeAttribute('letter-spacing');
  };

  function measure(s: string, size: number, o2?: Pick<TextOptions, 'font' | 'serif' | 'weight'>): number {
    const z = size * ts;
    const t = el('text', { x: 0, y: 0, 'font-size': z, opacity: 0 }, svg);
    letter(t, z, o2);
    t.textContent = caseOf(s);
    const w = t.getComputedTextLength();
    t.remove();
    return w;
  }

  const TONES: Record<ToneName, string> = {
    ink: pal.ink,
    ink2: pal.ink2,
    faint: pal.faint,
    acc: pal.accText,
    onAcc: pal.onAcc,
    onInk: pal.onInk,
    warm: pal.warm,
    cool: pal.cool,
  };

  /**
   * Lettering. o: { x, y (baseline of the first line), size 16, weight, anchor, maxW, lines 2, min 14, tone, own,
   * font 'hand' | 'serif', halo true }. Sizes are multiplied by the reader's text scale.
   */
  function makeText(w: LayerName | Element | null | undefined, text: string, o2: TextOptions = {}): Label {
    const size = (o2.size ?? 16) * ts;
    const str = caseOf(text);
    const t = el(
      'text',
      { x: o2.x ?? 0, y: o2.y ?? 0, 'font-size': size, 'text-anchor': o2.anchor ?? 'middle' },
      where(w ?? 'labels'),
    );
    letter(t, size, o2);
    if (o2.halo !== false && S.halo) {
      t.setAttribute('paint-order', 'stroke');
      t.setAttribute('stroke', pal.halo ?? pal.paper);
      t.setAttribute('stroke-width', String(S.halo));
      t.setAttribute('stroke-linejoin', 'round');
    }
    if (o2.own) t.setAttribute('data-own', o2.own);
    if (o2.small) t.setAttribute('data-small', '');
    const lh = o2.lh ?? 1.12;
    let rows: string[] = [str];
    let sz = size;
    if (o2.maxW !== undefined) {
      const maxW = o2.maxW;
      const run = (s: string, z: number): number => {
        t.setAttribute('font-size', String(z));
        if (T.spacing) t.setAttribute('letter-spacing', String(f1(T.spacing * z)));
        t.textContent = s;
        return t.getComputedTextLength();
      };
      const wrap = (z: number): string[] => {
        const out: string[] = [];
        let cur = '';
        for (const word of str.split(/\s+/)) {
          const c = cur ? `${cur} ${word}` : word;
          if (cur && run(c, z) > maxW) {
            out.push(cur);
            cur = word;
          } else cur = c;
        }
        if (cur) out.push(cur);
        return out;
      };
      const maxLines = o2.lines ?? 2;
      const min = (o2.min ?? 14) * ts;
      rows = wrap(sz);
      while ((rows.length > maxLines || Math.max(...rows.map((s) => run(s, sz))) > maxW) && sz > min) {
        sz -= 0.5;
        rows = wrap(sz);
      }
      if (rows.length > maxLines) {
        rows = rows.slice(0, maxLines);
        rows[maxLines - 1] = `${at(rows, maxLines - 1).replace(/\s*\S*$/, '')}…`;
      }
      t.textContent = '';
    }
    t.setAttribute('font-size', String(sz));
    if (T.spacing) t.setAttribute('letter-spacing', String(f1(T.spacing * sz)));
    if (rows.length === 1) t.textContent = at(rows, 0);
    else
      rows.forEach((s, i) => {
        const sp = el('tspan', { x: o2.x ?? 0, dy: i === 0 ? 0 : f1(sz * lh) }, t);
        sp.textContent = s;
      });
    let currentTone = '';
    const lab: Label = {
      el: t,
      rows: rows.length,
      size: sz,
      lh,
      tone(name) {
        const c = TONES[name];
        if (currentTone !== c) {
          currentTone = c;
          t.setAttribute('fill', c);
        }
        return lab;
      },
      move(x, y, anchor) {
        t.setAttribute('x', String(f1(x)));
        t.setAttribute('y', String(f1(y)));
        if (anchor) t.setAttribute('text-anchor', anchor);
        t.querySelectorAll('tspan').forEach((s) => s.setAttribute('x', String(f1(x))));
        return lab;
      },
      box() {
        const b = t.getBBox();
        return { x: b.x, y: b.y, width: b.width, height: b.height };
      },
      height: rows.length * sz * lh,
      ascent: sz * 0.78,
    };
    lab.tone(o2.tone ?? 'ink');
    return lab;
  }

  // The highlight behind a label (a marker swipe unless the style draws its own). swipe.set(v): 0 hidden, 1 fully on.
  function makeSwipe(box: Box, o2: SwipeOptions = {}): Swipe {
    if (S.swipe) return S.swipe(k, box, o2);
    const p = handPen(`${seed}:sw:${box.x.toFixed(0)}:${box.y.toFixed(0)}`, Math.max(0.3, wob));
    const r = p.rnd;
    const x0 = box.x - 5;
    const x1 = box.x + box.width + 5;
    const y0 = box.y + box.height * 0.12;
    const y1 = box.y + box.height * 0.98;
    const dd = `M${f1(x0)} ${f1(y0 + r() * 2)}L${f1(x1)} ${f1(y0 - 1 + r() * 2)}L${f1(x1 - 2 + r() * 3)} ${f1(y1)}L${f1(
      x0 + r() * 3,
    )} ${f1(y1 + r() * 1.5)}Z`;
    swipes += 1;
    const cid = id(`s${swipes}`);
    const cp = el('clipPath', { id: cid }, defs);
    const cr = el('rect', { x: x0 - 2, y: y0 - 4, width: 0, height: y1 - y0 + 8 }, cp);
    const s = el(
      'path',
      { d: dd, fill: o2.color ?? pal.swipe, 'clip-path': `url(#${cid})`, 'data-swipe': '1' },
      where(o2.layer ?? 'back'),
    );
    let lastV = -1;
    return {
      el: s,
      set(v) {
        const value = clamp(v);
        if (Math.abs(value - lastV) < 1e-3) return;
        lastV = value;
        cr.setAttribute('width', String(f1((x1 - x0 + 4) * value)));
      },
    };
  }

  // ----------------------------------------------------------------------------------------------- obstacles and places
  function blockPart(part: Part, pad = 3): void {
    part.blocked = true;
    if (part.kind === 'line' && 'getTotalLength' in part.ink) {
      const path = part.ink as SVGPathElement;
      const L = path.getTotalLength(); // pathLength=1 does not change getTotalLength
      const n = Math.max(2, Math.ceil(L / 7));
      for (let i = 0; i <= n; i += 1) {
        const q = path.getPointAtLength((L * i) / n);
        obstacles.push({ x: q.x - pad, y: q.y - pad, width: pad * 2, height: pad * 2, own: part.id });
      }
    } else {
      const b = part.ink.getBBox();
      obstacles.push({ x: b.x - 1, y: b.y - 1, width: b.width + 2, height: b.height + 2, own: part.id });
    }
  }

  function place(
    lab: Label,
    target: Box,
    sides: readonly Side[] = ['right', 'left', 'below', 'above'],
    gap = 6,
    own?: string,
    po: { readonly slide?: boolean } = {},
  ): { ok: boolean; box: Box } {
    const slide = po.slide ?? !!o.slide;
    const h = lab.height;
    const asc = lab.ascent;
    const cands: [number, number, 'start' | 'middle' | 'end'][] = [];
    const cx = target.x + target.width / 2;
    const cy = target.y + target.height / 2;
    const shifts = [0, -10, 10, -20, 20, -32, 32];
    for (const side of sides)
      for (const s of shifts) {
        if (side === 'right') cands.push([target.x + target.width + gap, cy - h / 2 + asc + s, 'start']);
        if (side === 'left') cands.push([target.x - gap, cy - h / 2 + asc + s, 'end']);
        if (side === 'below') cands.push([cx + s * 1.5, target.y + target.height + gap + asc, 'middle']);
        if (side === 'above') cands.push([cx + s * 1.5, target.y - gap - h + asc, 'middle']);
        if (side === 'inside') cands.push([cx, cy - h / 2 + asc + s * 0.3, 'middle']);
      }
    let best: { score: number; x: number; y: number; a: 'start' | 'middle' | 'end'; r: Box } | null = null;
    for (const [cx0, y, a] of cands) {
      let x = cx0;
      lab.move(x, y, a);
      let b = lab.box();
      if (slide) {
        const dx = b.x < 3 ? 3 - b.x : b.x + b.width > W - 3 ? W - 3 - (b.x + b.width) : 0;
        // Only sideways: the height is often still provisional here (programs place labels before finish).
        if (dx) {
          x += dx;
          lab.move(x, y, a);
          b = lab.box();
        }
      }
      const r: Box = { x: b.x - 2, y: b.y - 1, width: b.width + 4, height: b.height + 2 };
      let score = r.x < 2 || r.y < 2 || r.x + r.width > W - 2 || r.y + r.height > H - 2 ? 1e6 : 0;
      for (const ob of obstacles) if (!own || ob.own !== own) score += overlap(r, ob);
      if (!best || score < best.score) best = { score, x, y, a, r };
      if (score === 0) break;
    }
    if (!best) throw new Error('no place for a label');
    lab.move(best.x, best.y, best.a);
    obstacles.push({ ...best.r, own: '__label' });
    return { ok: best.score === 0, box: best.r };
  }

  // A person standing with feet at (x, feetY), h tall: an ink silhouette unless the style draws its own.
  function makeFigure(x: number, feetY: number, h: number, pose: Pose = 'stand', fo: FigureOptions = {}): SVGGElement {
    if (S.figure) return S.figure(k, x, feetY, h, pose, fo);
    const g = el('g', { 'data-figure': pose }, where(fo.layer ?? 'shapes'));
    const fct = fo.facing === -1 ? -1 : 1;
    const c = fo.tone === 'acc' ? pal.acc : pal.ink;
    const X = (dx: number): number => x + dx * fct * h;
    const Y = (dy: number): number => feetY - dy * h;
    const p = handPen(`${seed}:fig:${x.toFixed(0)}`, wob);
    el('path', { d: p.circle(X(0.01), Y(0.885), h * 0.095, 0.4), fill: c }, g);
    const torso: Point[] = [
      [X(-0.12), Y(0.75)],
      [X(0.12), Y(0.75)],
      [X(0.09), Y(0.43)],
      [X(-0.09), Y(0.43)],
    ];
    el(
      'path',
      { d: p.poly(torso, true, 0.4), fill: c, stroke: c, 'stroke-width': h * 0.05, 'stroke-linejoin': 'round' },
      g,
    );
    const limb = (pts: readonly Point[], wd: number): SVGPathElement =>
      el('path', { d: p.curve(pts, 0.3), fill: 'none', stroke: c, 'stroke-width': wd, ...cap }, g);
    const lw = h * 0.085;
    const aw = h * 0.065;
    if (pose === 'walk') {
      limb(
        [
          [X(-0.04), Y(0.45)],
          [X(-0.12), Y(0.22)],
          [X(-0.2), Y(0.02)],
        ],
        lw,
      );
      limb(
        [
          [X(0.04), Y(0.45)],
          [X(0.1), Y(0.22)],
          [X(0.2), Y(0.02)],
        ],
        lw,
      );
    } else {
      limb(
        [
          [X(-0.05), Y(0.45)],
          [X(-0.06), Y(0.22)],
          [X(-0.07), Y(0.02)],
        ],
        lw,
      );
      limb(
        [
          [X(0.05), Y(0.45)],
          [X(0.06), Y(0.22)],
          [X(0.07), Y(0.02)],
        ],
        lw,
      );
    }
    const back: Point[] = [
      [X(-0.11), Y(0.72)],
      [X(-0.15), Y(0.58)],
      [X(-0.14), Y(0.44)],
    ];
    if (pose === 'point') {
      limb(back, aw);
      limb(
        [
          [X(0.11), Y(0.72)],
          [X(0.26), Y(0.74)],
          [X(0.4), Y(0.77)],
        ],
        aw,
      );
    } else if (pose === 'wave') {
      limb(back, aw);
      limb(
        [
          [X(0.11), Y(0.72)],
          [X(0.2), Y(0.86)],
          [X(0.22), Y(1.0)],
        ],
        aw,
      );
    } else if (pose === 'think') {
      limb(back, aw);
      limb(
        [
          [X(0.11), Y(0.71)],
          [X(0.16), Y(0.6)],
          [X(0.07), Y(0.8)],
        ],
        aw,
      );
    } else if (pose === 'walk') {
      limb(
        [
          [X(-0.11), Y(0.72)],
          [X(-0.2), Y(0.58)],
          [X(-0.24), Y(0.46)],
        ],
        aw,
      );
      limb(
        [
          [X(0.11), Y(0.72)],
          [X(0.19), Y(0.6)],
          [X(0.25), Y(0.5)],
        ],
        aw,
      );
    } else {
      limb(back, aw);
      limb(
        [
          [X(0.11), Y(0.72)],
          [X(0.15), Y(0.58)],
          [X(0.14), Y(0.44)],
        ],
        aw,
      );
    }
    return g;
  }

  // The ground and the viewBox height. Default: Ammer's pale grid of dots, fading out towards the top.
  let groundDefs: Element[] = [];
  function finish(h?: number): number {
    H = Math.max(220, Math.min(360, Math.ceil(h || H)));
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    plateSize(svg, W, H);
    if (svg.firstChild !== defs) svg.insertBefore(defs, svg.firstChild);
    layers.ground.replaceChildren();
    // The ground is laid again on every call: what the last call added to the defs goes, so ids stay unique.
    groundDefs.forEach((node) => node.remove());
    const before = new Set(Array.from(defs.children));
    const lay = (): void => {
      if (S.ground) {
        S.ground(k, H, layers.ground);
        return;
      }
      const pat = el('pattern', { id: id('dots'), width: 14, height: 14, patternUnits: 'userSpaceOnUse' }, defs);
      el('circle', { cx: 7, cy: 7, r: 1.25, fill: pal.dot }, pat);
      const lg = el('linearGradient', { id: id('dg'), x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      el('stop', { offset: 0, 'stop-color': '#777' }, lg);
      el('stop', { offset: 0.55, 'stop-color': '#fff' }, lg);
      el('stop', { offset: 1, 'stop-color': '#fff' }, lg);
      const m = el('mask', { id: id('dm'), maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H }, defs);
      el('rect', { x: 0, y: 0, width: W, height: H, fill: `url(#${id('dg')})` }, m);
      el('rect', { x: 0, y: 0, width: W, height: H, fill: pal.paper, 'data-bg': '1' }, layers.ground);
      el(
        'rect',
        { x: 0, y: 0, width: W, height: H, fill: `url(#${id('dots')})`, mask: `url(#${id('dm')})`, 'data-bg': '1' },
        layers.ground,
      );
    };
    lay();
    groundDefs = Array.from(defs.children).filter((node) => !before.has(node));
    return H;
  }

  // ------------------------------------------------------------------------------------------ label and follow helpers
  /**
   * k.label(target, text, o): a label beside its piece. target is a part (or a box); sides o.sides (default right, left,
   * above, below); size o.size 15, o.maxW 130, o.lines 2. If the free spot is more than o.lead (14) units from the
   * piece, a thin leader line joins them. The label gets .swipe (the style's highlight) and .lead (the leader).
   */
  function makeLabel(
    target: Part | Box,
    str: string,
    o2: {
      readonly size?: number;
      readonly maxW?: number;
      readonly lines?: number;
      readonly sides?: readonly Side[];
      readonly gap?: number;
      readonly inside?: boolean;
      readonly lead?: number;
    } = {},
  ): Label {
    allParts.forEach((p) => {
      if (!p.blocked) blockPart(p);
    }); // every shape drawn so far is an obstacle
    const isPart = 'bbox' in target;
    const box: Box = isPart ? target.bbox() : target;
    const own = isPart ? target.id : undefined;
    const lab = makeText('labels', str, {
      size: o2.size ?? 15,
      maxW: o2.maxW ?? 130,
      lines: o2.lines ?? 2,
      min: 14,
      own,
    });
    const res = place(
      lab,
      box,
      o2.inside ? ['inside'] : (o2.sides ?? ['right', 'left', 'above', 'below']),
      o2.gap ?? 6,
      own,
      {
        slide: true,
      },
    );
    if (
      !res.ok &&
      !o2.inside &&
      isPart &&
      target.kind === 'fill' &&
      box.width > lab.box().width + 8 &&
      box.height > lab.height + 6
    )
      place(lab, box, ['inside'], 0, own, { slide: true });
    const lead = el(
      'path',
      {
        d: '',
        fill: 'none',
        stroke: pal.ink2,
        'stroke-width': 1.2,
        'stroke-linecap': 'round',
        'stroke-dasharray': '2 3',
        opacity: 0.8,
      },
      layers.back,
    );
    lab.lead = lead;
    let inner: Swipe | null = null;
    let cur = 0;
    const sync = (): void => {
      // the leader and the highlight follow the label wherever it is now
      const b = lab.box();
      const px = clamp(b.x + b.width / 2, box.x, box.x + box.width);
      const py = clamp(b.y + b.height / 2, box.y, box.y + box.height);
      const qx = clamp(px, b.x - 2, b.x + b.width + 2);
      const qy = clamp(py, b.y - 2, b.y + b.height + 2);
      lead.setAttribute(
        'd',
        !o2.inside && Math.hypot(px - qx, py - qy) > (o2.lead ?? 14) ? `M${f1(qx)} ${f1(qy)}L${f1(px)} ${f1(py)}` : '',
      );
      if (inner) inner.el.remove();
      inner = makeSwipe(b);
      inner.set(cur);
    };
    const baseMove = lab.move.bind(lab);
    lab.move = (x, y, anchor) => {
      baseMove(x, y, anchor);
      if (inner) sync();
      return lab;
    };
    lab.swipe = {
      get el() {
        if (!inner) throw new Error('the label has no highlight yet');
        return inner.el;
      },
      set(v) {
        cur = v;
        if (inner) inner.set(v);
      },
    };
    sync();
    return lab;
  }

  /**
   * k.follow(state, items): the standard way to follow the reader. items in reading order: { id, part | parts, label }.
   * Item i is reached as `reached(state, items.length)` passes i; the lit item (or, when nothing is lit, the newest
   * reached) gets focus 1: its parts take the accent, its label the accent tone and its highlight.
   */
  function follow(state: FollowState | null, items: readonly FollowItem[]): { level: number; focus: number }[] {
    const n = items.length;
    const r = reached(state, n);
    const lit = state?.lit ?? [];
    const litHere = items.some((it) => lit.includes(it.id));
    const cur = litHere ? -1 : Math.ceil(r - 1e-6) - 1;
    return items.map((it, i) => {
      const level = clamp(r - i);
      const focus = (litHere ? lit.includes(it.id) : i === cur) ? 1 : 0;
      (it.parts ?? (it.part ? [it.part] : [])).forEach((p) => p.set(level, focus));
      if (it.label) {
        it.label.tone(focus && level > 0.3 ? 'acc' : level > 0.5 ? 'ink' : 'faint');
        if (it.label.swipe) it.label.swipe.set(focus * level);
        if (it.label.lead) it.label.lead.setAttribute('opacity', (0.25 + 0.6 * level).toFixed(2));
      }
      return { level, focus };
    });
  }

  // --------------------------------------------------------------------------------------------------------- the audit
  /**
   * Sixty-one points along a stroke in its own coordinates, found once: the audit runs at every state of a picture, and
   * sampling a path (`getTotalLength`, then `getPointAtLength` sixty-one times) was nine tenths of its cost. What moves from
   * state to state is the opacity of a part, never its path, so the points are kept with what they were sampled from.
   */
  const sampled = new WeakMap<Element, { readonly shape: string; readonly pts: readonly Point[] }>();
  const GEOMETRY = ['d', 'points', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height'];
  function along(e: SVGGeometryElement): readonly Point[] {
    const shape = GEOMETRY.map((name) => e.getAttribute(name) ?? '').join('|');
    const known = sampled.get(e);
    if (known !== undefined && known.shape === shape) return known.pts;
    const L = e.getTotalLength();
    const pts: Point[] = [];
    for (let q = 0; q <= 60; q += 1) {
      const p = e.getPointAtLength((L * q) / 60);
      pts.push([p.x, p.y]);
    }
    sampled.set(e, { shape, pts });
    return pts;
  }

  /**
   * What is wrong with the plate as it is now: a label outside it, under 13 px (11 with `data-small`), over another
   * label, over a stroke, or over a filled part that is not its own. Everything is measured in plate units; `scale` is
   * how many screen pixels one plate unit is, so the size floor is the reader's.
   */
  function audit(scale = 1): string[] {
    const faults: string[] = [];
    const opacityOf = (e: Element): number => {
      let product = 1;
      for (let n: Element | null = e; n && n !== svg; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
        product *= Number(cs.opacity);
      }
      return product;
    };
    const texts = Array.from(svg.querySelectorAll('text')).filter(
      (t) => (t.textContent ?? '').trim() !== '' && opacityOf(t) > 0.15,
    );
    const boxes = texts.map((t) => {
      const b = t.getBBox();
      return { t, x: b.x, y: b.y, width: b.width, height: b.height };
    });
    // What a label must stay off, in plate units: strokes as points along their centre line, fills as shapes.
    const screen = svg.getScreenCTM();
    const toPlate = screen ? screen.inverse() : null;
    const strokes: { part: string | null; name: string; pts: Point[]; pad: number }[] = [];
    const fills: { part: string | null; name: string; e: SVGGeometryElement; inverse: DOMMatrix }[] = [];
    if (toPlate) {
      for (const e of Array.from(
        svg.querySelectorAll<SVGGeometryElement>('path[data-ob], line[data-ob], polyline[data-ob]'),
      )) {
        if (opacityOf(e) <= 0.15) continue;
        const own = e.getScreenCTM();
        if (!own) continue;
        const m = toPlate.multiply(own);
        const cs = getComputedStyle(e);
        const part = e.closest('[data-part]')?.getAttribute('data-part') ?? null;
        if (cs.stroke !== 'none') {
          const pts = along(e).map((p): Point => [m.a * p[0] + m.c * p[1] + m.e, m.b * p[0] + m.d * p[1] + m.f]);
          strokes.push({ part, name: e.tagName, pts, pad: Math.max(0, (parseFloat(cs.strokeWidth) || 1) / 2 - 1) });
        }
        if (cs.fill !== 'none') fills.push({ part, name: e.tagName, e, inverse: m.inverse() });
      }
    }
    boxes.forEach((a, i) => {
      const name = (a.t.textContent ?? '').slice(0, 36);
      if (a.x < -1 || a.y < -1 || a.x + a.width > W + 1 || a.y + a.height > H + 1) faults.push(`outside: "${name}"`);
      const fs = parseFloat(a.t.getAttribute('font-size') ?? getComputedStyle(a.t).fontSize) * scale;
      if (fs < 11 || (fs < 13 && !a.t.hasAttribute('data-small'))) faults.push(`small: "${name}" ${fs.toFixed(1)}px`);
      for (let j = i + 1; j < boxes.length; j += 1) {
        const other = at(boxes, j);
        if (overlap(a, other) > 6) faults.push(`text/text: "${name}" x "${(other.t.textContent ?? '').slice(0, 36)}"`);
      }
      const own = a.t.getAttribute('data-own');
      for (const f of fills) {
        if (own && f.part === own) continue;
        let hits = 0;
        for (let gx = 1; gx <= 9; gx += 1)
          for (let gy = 1; gy <= 3; gy += 1) {
            const point = new DOMPoint(
              a.x + (a.width * gx) / 10,
              a.y + a.height * (0.25 + 0.25 * (gy - 1)),
            ).matrixTransform(f.inverse);
            if (f.e.isPointInFill(point)) hits += 1;
          }
        if (hits >= 2) {
          faults.push(`text/part: "${name}" over ${f.part ?? f.name} (${hits}/27)`);
          break;
        }
      }
      for (const s of strokes) {
        if (own && s.part === own) continue;
        const hit = s.pts.some(
          ([x, y]) => x >= a.x - s.pad && x <= a.x + a.width + s.pad && y >= a.y - s.pad && y <= a.y + a.height + s.pad,
        );
        if (hit) {
          faults.push(`text/stroke: "${name}" over ${s.part ?? s.name}`);
          break;
        }
      }
    });
    return faults;
  }

  if (S.defs) S.defs(k, defs);
  return k;
}
