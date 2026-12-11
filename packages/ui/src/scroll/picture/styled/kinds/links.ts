import { figureValue } from '../../../model';
import { at, clamp, sum } from '../util';
import { startPen } from '../pen';
import { makeTimeline } from '../timeline';
import type { Box, DrawEnv, Label, Part, Point, Side, StateList, StyledDrawing, Swipe, Tween } from '../types';
import { toneOf, type PictureOf } from './common';

type LinksPicture = PictureOf<'links'>;
type PictureNode = LinksPicture['nodes'][number];
type PictureLink = LinksPicture['links'][number];
type Edge = 'top' | 'bottom' | 'left' | 'right';

/** The plate margin. */
const SIDE = 12;
/** A node's label size. */
const FS = 15;

/** Where a node sits: the centre and the size of its pill. */
interface Rect {
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** The label size this row of a `rows` layout settled on. */
  fs?: number;
}

interface NodeW {
  readonly n: PictureNode;
  readonly i: number;
  readonly group: number;
  /** The index of the first link that touches the node, when there is one. */
  first: number | undefined;
  /** The link index from which the node is inked: -1 from the start, null never (a node nothing touches stays pencilled). */
  base: number | null;
  r: Rect;
  x0: number;
  y0: number;
  part: Part | null;
  lab: Label | null;
}

interface LinkW {
  readonly l: PictureLink;
  readonly i: number;
  readonly a: NodeW;
  readonly b: NodeW;
  sa: Edge;
  sb: Edge;
  offa: number;
  offb: number;
  apex: Point;
  part: Part | null;
  t: Label | null;
  sw: Swipe | null;
}

/** How wide a link is drawn: with a figure, in proportion to the largest figure; else by its weight. */
export function linkWidths(links: readonly PictureLink[]): readonly number[] {
  const numbers = links.flatMap((l) => (l.value === undefined ? [] : [Math.abs(figureValue(l.value))]));
  const vmax = numbers.length > 0 ? Math.max(...numbers) : 1;
  return links.map((l) => {
    if (l.value !== undefined) return 1.8 + 3.6 * clamp(Math.abs(figureValue(l.value)) / (vmax || 1));
    if (l.weight === 'strong') return 5.2;
    if (l.weight === 'medium') return 3.4;
    if (l.weight === 'weak') return 1.9;
    return 3.2;
  });
}

/**
 * Links: nodes as pills in columns, in rows or in one sentence, joined by hand-inked links that draw on as the story
 * reaches them (`upTo` counts links). A node is inked from the first link that touches it (or from the start with
 * `always`), a link's width is its figure or its weight, an arc over a sentence is as high as it is long, and a heading
 * names each column or row. Every pill is as wide as its label needs and as tall as its lines. (Round 6's
 * `MIXKINDS.links`; the product has no hand placement `x`, no `off` and no sketch note: a links picture is never a
 * sketch. The prototype's packets that ran along directed links are left out.)
 */
export function drawLinks(svg: SVGSVGElement, pic: LinksPicture, states: StateList, env: DrawEnv): StyledDrawing {
  const k = startPen(svg, {
    style: env.style,
    dark: env.dark,
    accent: env.accent,
    seed: env.seed,
    textScale: env.textScale,
  });
  const W = k.W;
  const layout = pic.layout;
  const directed = pic.directed === true;
  const tl = makeTimeline(states);
  const measure = (s: string, size: number): number => k.measure(s, size);

  // ---------- nodes: sizes and positions
  const nodes: NodeW[] = pic.nodes.map((n, i) => ({
    n,
    i,
    group: n.group ?? 0,
    first: undefined,
    base: null,
    r: { cx: 0, cy: 0, w: 0, h: 0 },
    x0: 0,
    y0: 0,
    part: null,
    lab: null,
  }));
  const nodeById = new Map(nodes.map((nd) => [nd.n.id, nd]));
  const links: LinkW[] = pic.links.flatMap((l, i) => {
    const a = nodeById.get(l.from);
    const b = nodeById.get(l.to);
    return a && b && a !== b
      ? [
          {
            l,
            i,
            a,
            b,
            sa: 'top',
            sb: 'top',
            offa: 0,
            offb: 0,
            apex: [0, 0] as Point,
            part: null,
            t: null,
            sw: null,
          },
        ]
      : [];
  });
  const total = links.length;
  // The first link that touches a node decides when it is inked.
  links.forEach((lk) => {
    for (const nd of [lk.a, lk.b]) if (nd.first === undefined) nd.first = lk.i;
  });
  nodes.forEach((nd) => {
    nd.base = nd.n.always === true ? -1 : nd.first === undefined ? null : nd.first;
  });
  const widths = linkWidths(links.map((lk) => lk.l));

  const groupIds = [...new Set(nodes.map((nd) => nd.group))].sort((a, b) => a - b);
  const byGroup = groupIds.map((g) => nodes.filter((nd) => nd.group === g));
  const NH1 = 32;
  const NH2 = 44;
  const NH3 = 58;
  // Measured text, whatever the lettering: whole words per line, at 14 px or more. `rowsOf` gives the lines a label needs in
  // a pill of width w; a node's height follows from them (1 line 32, 2 lines 44, 3 lines 58).
  const wordW = (nd: NodeW, sz: number): number => Math.max(...nd.n.label.split(/\s+/).map((w) => measure(w, sz)));
  const rowsOf = (nd: NodeW, sz: number, w: number): number => {
    let cur = '';
    let c = 0;
    for (const word of nd.n.label.split(/\s+/)) {
      const t = cur ? `${cur} ${word}` : word;
      if (cur && measure(t, sz) > w) {
        c += 1;
        cur = word;
      } else cur = t;
    }
    return c + 1;
  };
  const heightFor = (nl: number): number => (nl <= 1 ? NH1 : nl === 2 ? NH2 : NH3);
  // A probe: how tall a heading box is in this lettering.
  const probe = k.text('labels', 'Ag', { size: 15, tone: 'faint' });
  const HH = probe.box().height;
  probe.el.remove();

  const heads = pic.groups ?? [];
  const hasHead = heads.length > 0;
  const headH = hasHead ? (layout === 'rows' ? HH * 2 + 12 : HH + 8) : 0;
  let H: number; // the content decides, below
  const rects = new Map<NodeW, Rect>();

  if (layout === 'columns') {
    const G = groupIds.length;
    const gapMin = G >= 4 ? 30 : 40;
    const wcap = Math.min(120, (W - 2 * SIDE - (G - 1) * gapMin) / G);
    // a column is as wide as its widest label (to the cap), but never narrower than its longest word at 14 px
    const cw = byGroup.map((col) => Math.min(wcap, Math.max(58, ...col.map((nd) => measure(nd.n.label, FS) + 18))));
    byGroup.forEach((col, gi) => {
      cw[gi] = Math.max(at(cw, gi), Math.max(...col.map((nd) => wordW(nd, 14))) + 12);
    });
    const over = sum(cw) + (G - 1) * 12 - (W - 2 * SIDE);
    if (over > 0) {
      const tot = sum(cw);
      cw.forEach((w, i) => {
        cw[i] = w - (over * w) / tot;
      });
    }
    const nl = Math.max(...byGroup.map((col, gi) => Math.max(...col.map((nd) => rowsOf(nd, 14.5, at(cw, gi) - 6)))));
    const N = Math.max(...byGroup.map((c) => c.length));
    const nh = nl >= 2 ? heightFor(nl) : N <= 4 ? 40 : NH1;
    let gy = N >= 5 ? 14 : 24;
    // too tall for the plate (taller pills from wide lettering): the gaps give way first
    while (gy > 8 && N * (nh + gy) + headH + 28 > 360) gy -= 2;
    const slot = nh + gy;
    const span = N * slot;
    const gap = G > 1 ? (W - 2 * SIDE - sum(cw)) / (G - 1) : 0;
    const contentH = span + headH;
    H = Math.max(220, Math.min(360, contentH + 28));
    const contentTop = (H - contentH) / 2;
    const top = contentTop + headH + gy / 2;
    let x = G > 1 ? SIDE : (W - at(cw, 0)) / 2;
    byGroup.forEach((col, gi) => {
      const n = col.length;
      col.forEach((nd, r) => {
        rects.set(nd, { cx: x + at(cw, gi) / 2, cy: top + ((r + 0.5) * span) / n - gy / 2, w: at(cw, gi), h: nh });
      });
      x += at(cw, gi) + gap;
    });
  } else if (layout === 'rows') {
    const R = groupIds.length;
    let rowGap = R <= 2 ? 120 : R === 3 ? 84 : 62;
    const avail = W - 2 * SIDE;
    // each row: measured widths; a row that is too wide first loses padding, then wraps its words onto more lines
    const TRIES: readonly (readonly [number, number, number])[] = [
      [FS, 16, 8],
      [14, 14, 6],
      [14, 12, 5],
      [14, 10, 4],
    ];
    const rowInfo = byGroup.map((row) => {
      for (const [fs, padX, gp] of TRIES) {
        const ws = row.map((nd) => Math.max(46, measure(nd.n.label, fs) + padX));
        const tot = sum(ws) + (row.length - 1) * gp;
        if (tot <= avail) return { row, ws, fs, lines: 1 };
      }
      const gp = 4;
      const room = avail - (row.length - 1) * gp;
      const mn = row.map((nd) => wordW(nd, 14) + 8);
      const nat = row.map((nd) => measure(nd.n.label, 14) + 10);
      const smn = sum(mn);
      const snat = sum(nat);
      const t = smn >= room || snat <= smn ? (snat <= room ? 1 : 0) : clamp((room - smn) / (snat - smn));
      let ws = mn.map((m, i) => m + (at(nat, i) - m) * t);
      if (smn > room) ws = mn.map((m) => (m * room) / smn);
      return { row, ws, fs: 14, lines: Math.max(...row.map((nd, i) => rowsOf(nd, 14, at(ws, i) - 6))) };
    });
    const nh = heightFor(Math.max(...rowInfo.map((r) => r.lines)));
    const above = hasHead ? HH + 6 : 0;
    const belowH = hasHead && R > 1 ? HH + 6 : 0;
    const build = (): number => above + R * nh + (R - 1) * rowGap + belowH;
    let contentH = build();
    // too tall for the plate: the gaps between rows give way (links need about 28 px to show)
    if (contentH + 28 > 360 && R > 1) {
      rowGap = Math.max(28, rowGap - (contentH + 28 - 360) / (R - 1));
      contentH = build();
    }
    H = Math.max(220, Math.min(360, contentH + 28));
    const top = (H - contentH) / 2 + above;
    rowInfo.forEach((ri, gi) => {
      const cy = top + gi * (nh + rowGap) + nh / 2;
      const n = ri.row.length;
      const gap = n > 1 ? (avail - sum(ri.ws)) / (n - 1) : 0;
      let cxs: number[];
      if (n === 1 || gap > 46) {
        // few nodes: even slots so rows line up (a lone node sits in the middle)
        const slotW = avail / n;
        cxs = ri.row.map((_, c) => SIDE + slotW * (c + 0.5));
      } else {
        let x = SIDE;
        cxs = ri.row.map((_, c) => {
          const cx = x + at(ri.ws, c) / 2;
          x += at(ri.ws, c) + gap;
          return cx;
        });
      }
      // push apart any that touch, then back inside the plate
      const order = ri.row.map((_, c) => c).sort((p, q) => at(cxs, p) - at(cxs, q));
      for (let t = 1; t < order.length; t += 1) {
        const p = at(order, t - 1);
        const q = at(order, t);
        const need = at(cxs, p) + at(ri.ws, p) / 2 + 4 + at(ri.ws, q) / 2;
        if (at(cxs, q) < need) cxs[q] = need;
      }
      const lastI = at(order, order.length - 1);
      const over = at(cxs, lastI) + at(ri.ws, lastI) / 2 - (W - SIDE);
      if (over > 0)
        for (let t = order.length - 1; t >= 0; t -= 1) {
          const q = at(order, t);
          cxs[q] = at(cxs, q) - over;
          if (t < order.length - 1) {
            const nx = at(order, t + 1);
            const lim = at(cxs, nx) - at(ri.ws, nx) / 2 - 4 - at(ri.ws, q) / 2;
            if (at(cxs, q) > lim) cxs[q] = lim;
          }
        }
      ri.row.forEach((nd, c) => rects.set(nd, { cx: at(cxs, c), cy, w: at(ri.ws, c), h: nh, fs: ri.fs }));
    });
  } else {
    // sentence: words in one row, arcs over the top
    const row = nodes;
    const avail = W - 2 * SIDE;
    let fs = FS;
    let ws: number[] = [];
    const SENTENCE: readonly (readonly [number, number, number, number])[] = [
      [FS, 14, 34, 6],
      [14, 10, 32, 6],
      [14, 8, 30, 4],
      [14, 6, 28, 3],
    ];
    for (const [f, padX, minW, gp] of SENTENCE) {
      fs = f;
      ws = row.map((nd) => Math.max(minW, measure(nd.n.label, fs) + padX));
      if (sum(ws) + (row.length - 1) * gp <= avail) break;
    }
    const gap = row.length > 1 ? Math.min(18, (avail - sum(ws)) / (row.length - 1)) : 0;
    let x = (W - (sum(ws) + Math.max(0, gap) * (row.length - 1))) / 2;
    row.forEach((nd, c) => {
      rects.set(nd, { cx: x + at(ws, c) / 2, cy: 0, w: at(ws, c), h: NH1, fs });
      x += at(ws, c) + Math.max(0, gap);
    });
    // how tall the tallest arc stands: each arc is as high as it is long, and its label sits on top
    const rectOfNode = (nd: NodeW): Rect => {
      const r = rects.get(nd);
      if (!r) throw new Error('a node has no place');
      return r;
    };
    const arcHeight = (lk: LinkW): number =>
      22 + Math.min(170, Math.abs(rectOfNode(lk.b).cx - rectOfNode(lk.a).cx) * 0.5 + Math.abs(lk.a.i - lk.b.i) * 6);
    const room = Math.max(60, ...links.map((lk) => arcHeight(lk) + (lk.l.label || lk.l.value ? HH + 6 : 4)));
    const contentH = room + NH1 + 8;
    H = Math.max(220, Math.min(360, contentH + 22));
    const cy = H - 14 - NH1 / 2;
    rects.forEach((r) => {
      r.cy = cy;
    });
  }
  k.finish(H); // the placer below needs the real plate height
  nodes.forEach((nd) => {
    const r = rects.get(nd);
    if (!r) throw new Error('a node has no place');
    nd.r = r;
    nd.x0 = r.cx - r.w / 2;
    nd.y0 = r.cy - r.h / 2;
  });

  // ---------- anchors: which edge of a node a link leaves from, and where along that edge (spread so links do not pile up)
  const sideFor = (lk: LinkW): readonly [Edge, Edge] => {
    const A = lk.a.r;
    const B = lk.b.r;
    if (layout === 'sentence') return ['top', 'top'];
    if (layout === 'columns') {
      if (Math.abs(A.cx - B.cx) > 4) return A.cx < B.cx ? ['right', 'left'] : ['left', 'right'];
      return A.cy < B.cy ? ['bottom', 'top'] : ['top', 'bottom'];
    }
    if (Math.abs(A.cy - B.cy) > 4) return A.cy < B.cy ? ['bottom', 'top'] : ['top', 'bottom'];
    return ['top', 'top'];
  };
  const slots = new Map<string, { lk: LinkW; end: 'a' | 'b'; key: number }[]>();
  const slotOf = (nd: NodeW, side: Edge): { lk: LinkW; end: 'a' | 'b'; key: number }[] => {
    const name = `${nd.n.id}:${side}`;
    let list = slots.get(name);
    if (!list) {
      list = [];
      slots.set(name, list);
    }
    return list;
  };
  links.forEach((lk) => {
    const [sa, sb] = sideFor(lk);
    lk.sa = sa;
    lk.sb = sb;
    slotOf(lk.a, sa).push({ lk, end: 'a', key: sa === 'left' || sa === 'right' ? lk.b.r.cy : lk.b.r.cx });
    slotOf(lk.b, sb).push({ lk, end: 'b', key: sb === 'left' || sb === 'right' ? lk.a.r.cy : lk.a.r.cx });
  });
  slots.forEach((entries, name) => {
    const list = entries.sort((p, q) => p.key - q.key);
    const [id, side] = name.split(':');
    const nd = nodeById.get(id ?? '');
    if (!nd) return;
    const edge = side === 'left' || side === 'right' ? nd.r.h : nd.r.w;
    const step = Math.min(12, (edge * 0.8) / Math.max(1, list.length));
    list.forEach((s, j) => {
      const off = (j - (list.length - 1) / 2) * step;
      if (s.end === 'a') s.lk.offa = off;
      else s.lk.offb = off;
    });
  });
  const gapEnd = directed ? 3 : 1;
  const anchor = (lk: LinkW, end: 'a' | 'b'): Point => {
    const nd = end === 'a' ? lk.a : lk.b;
    const side = end === 'a' ? lk.sa : lk.sb;
    const o = end === 'a' ? lk.offa : lk.offb;
    const r = nd.r;
    const g = end === 'b' ? gapEnd : 0;
    if (side === 'right') return [r.cx + r.w / 2 + g, r.cy + o];
    if (side === 'left') return [r.cx - r.w / 2 - g, r.cy + o];
    if (side === 'bottom') return [r.cx + o, r.cy + r.h / 2 + g];
    return [r.cx + o, r.cy - r.h / 2 - g];
  };

  // ---------- the parts
  const lineParts: Part[] = links.map((lk, q) => {
    const A = anchor(lk, 'a');
    const B = anchor(lk, 'b');
    let pts: Point[];
    if (lk.sa === 'top' && lk.sb === 'top') {
      // arc over the top
      const dx = B[0] - A[0];
      const h = 22 + Math.min(170, Math.abs(dx) * 0.5 + Math.abs(lk.a.i - lk.b.i) * 6);
      const ty = Math.min(A[1], B[1]) - h;
      pts = [
        A,
        [A[0] + dx * 0.1, ty + h * 0.2],
        [A[0] + dx * 0.3, ty + h * 0.02],
        [A[0] + dx * 0.5, ty],
        [A[0] + dx * 0.7, ty + h * 0.02],
        [A[0] + dx * 0.9, ty + h * 0.2],
        B,
      ];
      lk.apex = [A[0] + dx * 0.5, ty];
    } else if (lk.sa === 'left' || lk.sa === 'right') {
      const dx = B[0] - A[0];
      pts = [A, [A[0] + dx * 0.32, A[1]], [B[0] - dx * 0.32, B[1]], B];
      if (Math.abs(A[1] - B[1]) < 1) pts = [A, [A[0] + dx / 2, A[1] + 0.01], B];
      lk.apex = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    } else {
      const dy = B[1] - A[1];
      pts = [A, [A[0], A[1] + dy * 0.34], [B[0], B[1] - dy * 0.34], B];
      if (Math.abs(A[0] - B[0]) < 1) pts = [A, [A[0] + 0.01, A[1] + dy / 2], B];
      lk.apex = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    }
    const ar = k.penFor(`l${lk.l.id}`).arrow(pts, { head: 9 });
    const part = k.part(lk.l.id, {
      kind: 'line',
      d: ar.shaft,
      ...(directed ? { head: ar.head } : {}),
      tone: toneOf(lk.l.tone),
      width: at(widths, q),
    });
    lk.part = part;
    return part;
  });

  const nodeParts: Part[] = nodes.map((nd) => {
    const r = nd.r;
    const part = k.part(nd.n.id, {
      kind: 'fill',
      d: k.penFor(`n${nd.n.id}`).rect(r.cx - r.w / 2, r.cy - r.h / 2, r.w, r.h, layout === 'sentence' ? 8 : 10),
      fill: k.pal.paper,
      tone: toneOf(nd.n.tone),
    });
    const lab = k.text('labels', nd.n.label, {
      x: r.cx,
      y: r.cy,
      size: r.fs ?? FS,
      maxW: r.w - 6,
      lines: 3,
      min: 14,
      own: nd.n.id,
      halo: false,
    });
    lab.move(r.cx, r.cy - lab.height / 2 + lab.ascent + (lab.rows > 1 ? 0 : 1), 'middle');
    nd.part = part;
    nd.lab = lab;
    return part;
  });

  // Obstacles: nodes and links first, then the labels that sit on links.
  nodeParts.forEach((p) => k.blockPart(p));
  lineParts.forEach((p) => k.blockPart(p, 2.5));
  // where the links run (sampled), so a heading can keep clear of them
  const linkPts: Point[] = lineParts.flatMap((p) => {
    const path = p.ink as SVGPathElement;
    const len = path.getTotalLength();
    const m = Math.max(8, Math.ceil(len / 6));
    const out: Point[] = [];
    for (let q = 0; q <= m; q += 1) {
      const pt = path.getPointAtLength((len * q) / m);
      out.push([pt.x, pt.y]);
    }
    return out;
  });
  // group headings
  const headLabs: Label[] = [];
  groupIds.forEach((g, gi) => {
    const lbl = heads[gi]?.label;
    if (!lbl) return;
    const mem = at(byGroup, gi);
    const rr = mem.map((nd) => nd.r);
    const first = at(rr, 0);
    const t = k.text('labels', lbl, {
      size: 15,
      maxW: layout === 'rows' ? 150 : first.w + 40,
      lines: 1,
      min: 14,
      tone: 'faint',
    });
    // by measured box: a column heading just above its column; a rows heading just above the first row or just below the others
    const putTop = (x: number, top: number, an: 'start' | 'middle' | 'end'): void => {
      t.move(x, 0, an);
      const b = t.box();
      t.move(x, top - b.y, an);
    };
    const hbox = t.box();
    if (layout === 'columns') putTop(first.cx, Math.min(...mem.map((nd) => nd.y0)) - 5 - hbox.height, 'middle');
    else if (gi === 0) putTop(SIDE + 2, first.cy - first.h / 2 - 3 - hbox.height, 'start');
    else {
      // below its row, at the left unless a link runs there: then the first free spot along the row
      const top = first.cy + first.h / 2 + 3;
      putTop(SIDE + 2, top, 'start');
      const free = (): boolean => {
        const b = t.box();
        return !linkPts.some(
          ([px, py]) => px >= b.x - 6 && px <= b.x + b.width + 6 && py >= b.y - 4 && py <= b.y + b.height + 4,
        );
      };
      for (let x = SIDE + 2; !free() && x < W - SIDE - 40; x += 20) putTop(x, top, 'start');
      if (!free()) putTop(SIDE + 2, top, 'start');
    }
    k.block(t.box(), '__head');
    headLabs.push(t);
  });
  // link labels
  links.forEach((lk) => {
    const txt = lk.l.label ?? lk.l.value ?? '';
    if (!txt) return;
    const t = k.text('labels', txt, { size: 15, maxW: 70, lines: 1, min: 14, own: lk.l.id, tone: 'ink2' });
    const ap = lk.apex;
    const b0: Box = { x: ap[0] - 2, y: ap[1] - 2, width: 4, height: 4 };
    const sides: readonly Side[] =
      layout === 'sentence'
        ? ['above', 'right', 'left', 'below']
        : layout === 'rows'
          ? ['right', 'left', 'above', 'below']
          : ['above', 'below', 'right', 'left'];
    k.place(t, b0, sides, 4, lk.l.id);
    lk.t = t;
    lk.sw = k.swipe(t.box());
  });

  return {
    height: H,
    caption: pic.caption,
    update(w: Tween) {
      const reached = tl.reachedAt(w, total);
      const litF = (id: string): number => tl.blend(w, (s) => (at(tl.info, s).lit.has(id) ? 1 : 0));
      const anyLit = at(tl.info, w.from).lit.size > 0 || at(tl.info, w.to).lit.size > 0;
      const hasUpTo = at(tl.info, tl.beat(w)).upTo !== undefined;
      const newest = Math.ceil(reached - 1e-6) - 1;
      links.forEach((lk, i) => {
        const lv = clamp(reached - i);
        let f = litF(lk.l.id);
        if (!anyLit && hasUpTo && i === newest) f = 1;
        lk.part?.set(lv, f);
        if (lk.t && lk.sw) {
          lk.t.el.setAttribute('opacity', clamp(lv * 1.4).toFixed(2));
          lk.t.tone(f > 0.5 ? 'acc' : 'ink2');
          lk.sw.set(f * lv);
        }
      });
      nodes.forEach((nd) => {
        const lf = litF(nd.n.id);
        let lv = nd.base === null ? 0 : nd.base < 0 ? 1 : clamp(reached - nd.base);
        lv = Math.max(lv, lf);
        // a node touched by a lit link is inked but keeps its ink look; only a lit node takes the accent
        nd.part?.set(lv, lf);
        nd.lab?.tone(lf > 0.5 && lv > 0.5 ? 'onAcc' : lv > 0.5 ? 'ink' : 'faint');
      });
    },
    pulse: (id) => k.emphasise(id),
    audit: (scale) => k.audit(scale),
    dispose() {
      svg.replaceChildren();
    },
  };
}
