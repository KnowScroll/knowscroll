import { at, clamp, ease, ramp, sum } from '../util';
import { startPen } from '../pen';
import { makeTimeline } from '../timeline';
import type { DrawEnv, Label, Part, StateList, StyledDrawing, Tween } from '../types';
import { accTint, probeOf, toneOf, type PictureOf } from './common';

type GridPicture = PictureOf<'grid'>;
type Cell = GridPicture['cells'][number];

/**
 * How much room the table keeps around its words, in plate units: `hp` and `cp` are the total side padding of a row heading and of a
 * cell, `vp` the padding above and below the words of a row, `rowMin` the least row, `head` the total side padding of a column heading
 * and `gap` the gap between cells. `roomy` is for three columns, whose cells are narrow enough that a few units either side decide
 * whether the words look set in a box or jammed against its edge (390 px, #895); `tight` is for lettering so wide that the others
 * cannot keep every word whole.
 */
interface Tier {
  readonly hp: number;
  readonly cp: number;
  readonly vp: number;
  readonly rowMin: number;
  readonly head: number;
  /** The height a column heading takes besides its lines: the air above it, and the underline's below. */
  readonly headV: number;
  readonly gap: number;
}
const ROOMY: Tier = { hp: 18, cp: 20, vp: 18, rowMin: 44, head: 16, headV: 16, gap: 6 };
const MIDDLING: Tier = { hp: 14, cp: 16, vp: 14, rowMin: 40, head: 12, headV: 13, gap: 5 };
const NORMAL: Tier = { hp: 10, cp: 12, vp: 12, rowMin: 36, head: 6, headV: 10, gap: 4 };
const TIGHT: Tier = { hp: 6, cp: 8, vp: 8, rowMin: 30, head: 6, headV: 10, gap: 4 };

interface Config extends Tier {
  readonly s: number;
  readonly wh: number;
  readonly cw: number;
  readonly hy: boolean;
  readonly cap: number;
  readonly headH: number;
  readonly rowH: readonly number[];
  readonly ok: boolean;
  readonly total: number;
}

/**
 * Grid: a real table, never squashed pills: a solid ink block per row heading, a paper-coloured card per cell with every
 * word of its text written inside, column headings underlined. The layout (type size 17 down to 13, heading width) is
 * searched so that the whole table fits the plate with every word whole. Rows ink in one by one; the lit row or cell
 * takes the accent. (Round 5's `MIXKINDS.grid`.)
 */
export function drawGrid(svg: SVGSVGElement, pic: GridPicture, states: StateList, env: DrawEnv): StyledDrawing {
  const cols = pic.columns;
  const rows = pic.rows;
  const cells = pic.cells;
  const nC = cols.length;
  const nR = rows.length;
  const k = startPen(svg, {
    style: env.style,
    dark: env.dark,
    accent: env.accent,
    seed: env.seed,
    textScale: env.textScale,
    H: 360,
  });
  const ts = k.ts;
  const pal = k.pal;
  const tl = makeTimeline(states);
  const cellAt: (Cell | null)[][] = rows.map((r) =>
    cols.map((c) => cells.find((x) => x.row === r.id && x.column === c.id) ?? null),
  );
  const rowCells = (i: number): readonly (Cell | null)[] => at(cellAt, i);
  const PAD = 6;
  const LH = 1.1;
  const TOP = 10;
  const pr = probeOf(k);
  const sizeOf = (c: Cell | null, s: number): number => (c && c.size === 'large' ? Math.min(s + 2.5, 19) : s);
  const evalCfg = (s: number, wh: number, tier: Tier, hy = false, cap = 99): Config => {
    const { hp, cp, vp, rowMin, head, headV, gap } = tier;
    const T0 = (str: string, size: number, width: number): string => (hy ? pr.hyph(str, size, width) : str);
    const cw = (360 - 2 * PAD - wh - nC * gap) / nC;
    let ok = true;
    const hl = cols.map((c) => {
      const r = pr.wrapN(T0(c.label, s, cw - head), s, cw - head);
      ok = ok && r.ok;
      return Math.min(r.rows.length, cap);
    });
    const headH = Math.max(...hl) * s * ts * LH + headV;
    const rowH = rows.map((r, i) => {
      const h0 = pr.wrapN(T0(r.label, s, wh - hp), s, wh - hp);
      ok = ok && h0.ok;
      let h = Math.min(h0.rows.length, cap) * s * ts * LH + vp;
      cols.forEach((_, j) => {
        const cell = at(rowCells(i), j);
        if (!cell) return;
        const sz = sizeOf(cell, s);
        const r2 = pr.wrapN(T0(cell.text, sz, cw - cp), sz, cw - cp);
        ok = ok && r2.ok;
        h = Math.max(h, Math.min(r2.rows.length, cap) * sz * ts * LH + vp + 2);
      });
      return Math.max(rowMin, h);
    });
    return { ...tier, s, wh, cw, hy, cap, headH, rowH, ok, total: TOP + headH + sum(rowH) + nR * gap + 6 };
  };
  let cfg: Config | null = null;
  const WHS = [66, 74, 84, 96, 108, 120];
  const WHT = [56, 62, 66, 74, 84, 96, 108, 120, 132, 144];
  // The roomy tiers are tried first, for three columns only; a table that cannot keep every word whole in them is set as it always was.
  for (const tier of nC >= 3 ? [ROOMY, MIDDLING, NORMAL, TIGHT] : [NORMAL, TIGHT]) {
    for (const s of [17, 16, 15, 14.5, 14]) {
      let best: Config | null = null;
      for (const wh of tier === TIGHT ? WHT : WHS) {
        const c = evalCfg(s, wh, tier);
        if (c.ok && c.total <= 352 && (!best || c.total < best.total)) best = c;
      }
      if (best) {
        cfg = best;
        break;
      }
    }
    if (cfg) break;
  }
  if (!cfg) {
    // nothing keeps every word whole inside the plate: whole words first, then the shortest table
    let best: Config | null = null;
    for (const tier of [NORMAL, TIGHT])
      for (const wh of WHT) {
        const c = evalCfg(14, wh, tier);
        if (c.ok && (!best || c.total < best.total)) best = c;
      }
    if (!best)
      for (const wh of WHT) {
        const c = evalCfg(14, wh, TIGHT, true); // hyphenate
        if (!best || c.total < best.total) best = c;
      }
    // still taller than the plate (far more words than a table can hold in this lettering): cut each cell at a few lines
    if (best && best.total > 352)
      for (const cap of [6, 5, 4, 3]) {
        let cut: Config | null = null;
        for (const hy of [false, true])
          for (const wh of WHT) {
            const c = evalCfg(14, wh, TIGHT, hy, cap);
            if (c.ok && c.total <= 352 && (!cut || c.total < cut.total)) cut = c;
          }
        if (cut) {
          best = cut;
          break;
        }
      }
    cfg = best;
  }
  if (!cfg) throw new Error('grid: no layout');
  const { s, wh, cw, hp, cp, vp, head, gap } = cfg;
  const HY = (str: string, size: number, width: number): string => (cfg.hy ? pr.hyph(str, size, width) : str);
  // Rows from the labels as the browser sets them: a lettering whose boxes are taller than the line estimate, or that wraps one
  // more line on another system, grows its row instead of spilling onto the row below (seen on Linux, #900).
  const real = (str: string, size: number, maxW: number, lines: number): number => {
    const t = k.text('labels', str, { x: 0, y: 0, size, maxW, lines, min: size, lh: LH, halo: false });
    const b = t.box();
    t.el.remove();
    return b.height;
  };
  const fitted = rows.map((r, i) => {
    let tallest = real(HY(r.label, s, wh - hp), s, wh - hp, Math.min(5, cfg.cap));
    cols.forEach((_, j) => {
      const cell = at(rowCells(i), j);
      if (!cell) return;
      const sz = sizeOf(cell, s);
      tallest = Math.max(tallest, real(HY(cell.text, sz, cw - cp), sz, cw - cp, Math.min(9, cfg.cap)));
    });
    return Math.max(at(cfg.rowH, i), Math.ceil(tallest) + vp + 2);
  });
  let rowH = fitted;
  const base = cfg.total + sum(fitted) - sum(cfg.rowH);
  const H = k.finish(Math.max(base, 220));
  const extra = Math.max(0, H - base);
  rowH = rowH.map((h) => h + Math.min(extra / nR, 34));
  let y = TOP + (H - (base + Math.min(extra, 34 * nR))) / 2;
  const colX = (j: number): number => PAD + wh + gap + j * (cw + gap);
  /** Sets a label in a row of height h at y0, centred by the box the browser gives it (not the line estimate). */
  const centreIn = (lab: Label, x: number, y0: number, h: number, anchor: 'start' | 'middle'): void => {
    const y1 = y0 + (h - lab.height) / 2 + lab.ascent;
    lab.move(x, y1, anchor);
    const b = lab.box();
    lab.move(x, y1 + (y0 + h / 2 - (b.y + b.height / 2)), anchor);
  };
  // column headings
  const hy = y;
  cols.map((c, j) => {
    const lab = k.text('labels', HY(c.label, s, cw - head), {
      x: colX(j) + cw / 2,
      y: 0,
      size: s,
      maxW: cw - head,
      lines: cfg.cap < 99 ? Math.min(4, cfg.cap) : 4,
      min: s,
      lh: LH,
      tone: 'ink2',
      halo: false,
    });
    lab.move(colX(j) + cw / 2, hy + 4 + (cfg.headV - 10) / 2 + lab.ascent, 'middle');
    return lab;
  });
  const headH = cfg.headH;
  cols.forEach((_, j) => {
    const pen = k.penFor(`col${j}`);
    k.el(
      'path',
      {
        d: pen.line(colX(j) + 4, hy + headH - 2, colX(j) + cw - 4, hy + headH - 2),
        stroke: pal.ink,
        'stroke-width': 2,
        fill: 'none',
        'stroke-linecap': 'round',
      },
      k.layer('lines'),
    );
  });
  y += headH + gap;
  interface Row {
    readonly id: string;
    readonly head: Part;
    readonly hl: Label;
    readonly cs: ({ cell: Cell; part: Part; lab: Label; j: number } | null)[];
  }
  const R: Row[] = rows.map((r, i) => {
    const pen = k.penFor(r.id);
    const h = at(rowH, i);
    const y0 = y;
    y += h + gap;
    const head = k.part(r.id, { d: pen.rect(PAD, y0, wh, h, 9) });
    const hl = k.text('labels', HY(r.label, s, wh - hp), {
      x: PAD + wh / 2,
      y: 0,
      size: s,
      maxW: wh - hp,
      lines: Math.min(5, cfg.cap),
      min: s,
      lh: LH,
      tone: 'faint',
      halo: false,
      own: r.id,
    });
    centreIn(hl, PAD + wh / 2, y0, h, 'middle');
    const cs = cols.map((_, j) => {
      const cell = at(rowCells(i), j);
      if (!cell) return null;
      const sz = sizeOf(cell, s);
      const p2 = k.penFor(cell.id);
      const part = k.part(cell.id, {
        d: p2.rect(colX(j), y0, cw, h, 9),
        fill: pal.well,
        tone: toneOf(cell.tone),
        accFill: accTint(pal),
      });
      const lab = k.text('labels', HY(cell.text, sz, cw - cp), {
        x: colX(j) + cp / 2,
        y: 0,
        anchor: 'start',
        size: sz,
        maxW: cw - cp,
        lines: Math.min(9, cfg.cap),
        min: sz,
        lh: LH,
        tone: 'faint',
        halo: false,
        own: cell.id,
      });
      centreIn(lab, colX(j) + cp / 2, y0, h, 'start');
      return { cell, part, lab, j };
    });
    return { id: r.id, head, hl, cs };
  });
  return {
    height: H,
    caption: pic.caption,
    update(w: Tween) {
      const Rr = tl.reachedAt(w, nR);
      R.forEach((row, i) => {
        const lv = ease(clamp(Rr - i));
        const rf =
          tl.blend(w, (b) => {
            const c = at(tl.info, b);
            if (c.lit.size > 0) return c.lit.has(row.id) || row.cs.some((x) => x && c.lit.has(x.cell.id)) ? 1 : 0;
            return c.upTo !== undefined && Math.min(c.upTo, nR) === i + 1 ? 1 : 0;
          }) * (lv > 0 ? 1 : 0);
        row.head.set(lv, rf);
        row.hl.tone(rf > 0.5 && lv > 0.3 ? 'onAcc' : lv > 0.5 ? 'onInk' : 'faint');
        row.cs.forEach((x) => {
          if (!x) return;
          const cl = ramp(lv, 0.08 * x.j, 0.6 + 0.08 * x.j);
          const cf =
            tl.blend(w, (b) => {
              const c = at(tl.info, b);
              if (c.lit.size > 0) return c.lit.has(row.id) || c.lit.has(x.cell.id) ? 1 : 0;
              return c.upTo !== undefined && Math.min(c.upTo, nR) === i + 1 ? 1 : 0;
            }) * (cl > 0 ? 1 : 0);
          x.part.set(cl, cf);
          x.lab.tone(cf > 0.5 && cl > 0.3 ? 'acc' : cl > 0.5 ? 'ink' : 'faint');
        });
      });
    },
    pulse: (id) => k.emphasise(id),
    audit: (scale) => k.audit(scale),
    dispose() {
      svg.replaceChildren();
    },
  };
}
