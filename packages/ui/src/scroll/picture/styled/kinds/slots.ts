import { isSketch } from '../../../model';
import { at, clamp, ease, lerp, sum } from '../util';
import { startPen } from '../pen';
import { makeTimeline } from '../timeline';
import type { DrawEnv, Label, Part, StateList, StyledDrawing, Swipe, Tween } from '../types';
import { toneOf, type PictureOf } from './common';
import { sketchNote } from './layout';

type SlotsPicture = PictureOf<'slots'>;
type Frame = SlotsPicture['frames'][number];
type Cell = Frame['cells'][number];

/** The plate margin. */
const SIDE = 12;
/** The levels of shading a grid cell has, 0 to this: a grid cell's bar is its level over this much of the cell's height. */
const LEVELS = 4;

/** One cell of a stack: where it is, what it holds and whether it is new in its row. */
interface StackCell {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly value: string;
  readonly cell: Cell;
  readonly isNew: boolean;
  part: Part | null;
  text: Label | null;
}

interface StackFrame {
  readonly frame: Frame;
  readonly row: StackCell[];
  y: number;
  lab: Label | null;
  sw: Swipe | null;
}

/** One place of the grid, which every frame fills with a value of its own. */
interface GridSlot {
  readonly j: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  id: string;
  /** Every id any frame gives this place. */
  readonly ids: Set<string>;
  part: Part | null;
  bar: SVGRectElement | null;
  texts: (Label | null)[];
}

/** The base columns a stack row of cells covers: each cell's `span` (1 when it has none). */
export const spanOfCells = (cells: readonly Cell[]): number => sum(cells.map((c) => Math.max(1, c.span ?? 1)));

/**
 * Where each cell of a stack row starts, in base columns, and how many it covers. The spans of every frame add up to the
 * same number, so a merged cell sits right under the cells it swallowed.
 */
export function stackSpans(cells: readonly Cell[]): readonly { readonly col: number; readonly span: number }[] {
  let col = 0;
  return cells.map((c) => {
    const span = Math.max(1, c.span ?? 1);
    const out = { col, span };
    col += span;
    return out;
  });
}

/** How full a grid cell is shaded, 0 to 1 (its `level` over the most levels there are). */
export const levelFraction = (cell: { readonly level?: number | undefined } | undefined): number =>
  clamp((cell?.level ?? 0) / LEVELS);

/**
 * Slots: the same few cells holding values that change step by step. A `stack` draws every frame as a row under the last
 * (a merged cell sits under the cells it swallowed), so the history stays in view; a `grid` is one table that shows the
 * frame reached, its values changing in place and its shading growing or shrinking. `upTo` counts frames. (Round 6's
 * `MIXKINDS.slots`; a grid cell's `level` is 0 to 4 here, 0 to 1 there, and the note follows `isSketch`.)
 */
export function drawSlots(svg: SVGSVGElement, pic: SlotsPicture, states: StateList, env: DrawEnv): StyledDrawing {
  const k = startPen(svg, {
    style: env.style,
    dark: env.dark,
    accent: env.accent,
    seed: env.seed,
    textScale: env.textScale,
  });
  const pal = k.pal;
  const W = k.W;
  const tl = makeTimeline(states);
  const frames = pic.frames;
  const F = frames.length;
  const layout = pic.layout;
  const sketch = isSketch(pic);
  const noteH = sketch ? 24 : 0;
  // A frame label that is too wide for one line in this lettering takes two (measured, whole words).
  const labRows = (str: string, size: number, maxW: number): number => {
    let c = 1;
    let cur = '';
    for (const w of str.split(/\s+/)) {
      const t = cur ? `${cur} ${w}` : w;
      if (cur && k.measure(t, size) > maxW) {
        c += 1;
        cur = w;
      } else cur = t;
    }
    return Math.min(2, c);
  };
  let H: number;
  const stackFrames: StackFrame[] = [];
  const stackCells: StackCell[] = [];
  const slotsOfGrid: GridSlot[] = [];
  const frameLabs: { readonly id: string; lab: Label; sw: Swipe }[] = [];

  if (layout === 'stack') {
    const base = Math.max(...frames.map((fr) => spanOfCells(fr.cells)));
    const cw = (W - 2 * SIDE) / base;
    const ch = base <= 8 ? 36 : 32;
    const two = frames.some((fr) => labRows(fr.label, 15, W - 2 * SIDE - 4) > 1);
    const labH = two ? 40 : 22;
    const gap = F <= 3 ? 24 : F === 4 ? 18 : 12;
    const contentH = F * (labH + ch) + (F - 1) * gap + noteH;
    H = Math.max(220, Math.min(360, contentH + 28));
    const top = (H - contentH) / 2;
    frames.forEach((fr, f) => {
      const y0 = top + f * (labH + ch + gap);
      const sf: StackFrame = { frame: fr, row: [], y: y0 + labH, lab: null, sw: null };
      const spans = stackSpans(fr.cells);
      const previous = f > 0 ? at(frames, f - 1) : null;
      const prevSpans = previous ? stackSpans(previous.cells) : [];
      fr.cells.forEach((c, j) => {
        const { col, span } = at(spans, j);
        const x = SIDE + col * cw;
        const w = span * cw - 3;
        // a cell is "new" (soft fill) when it merges columns or differs from what sat in its first column the row before
        const index = prevSpans.findIndex((s) => s.col === col);
        const before = previous && index >= 0 ? at(previous.cells, index) : null;
        const isNew =
          span > 1 ? !before || before.value !== c.value : previous !== null && (!before || before.value !== c.value);
        const rec: StackCell = {
          id: c.id ?? `${fr.id}:${j}`,
          x: x + 1.5,
          y: sf.y,
          w,
          h: ch,
          value: c.value ?? '',
          cell: c,
          isNew,
          part: null,
          text: null,
        };
        stackCells.push(rec);
        sf.row.push(rec);
      });
      stackFrames.push(sf);
    });
  } else {
    const first = at(frames, 0);
    const C = Math.max(2, Math.min(6, pic.columns ?? Math.ceil(Math.sqrt(first.cells.length))));
    const R = Math.ceil(first.cells.length / C);
    const rowLabels = pic.rowLabels ?? [];
    const colLabels = pic.colLabels ?? [];
    const hasRowSide = pic.rowTitle !== undefined || rowLabels.length > 0;
    const lw = hasRowSide ? (pic.rowTitle ? Math.min(120, Math.max(78, k.measure(pic.rowTitle, 15) + 14)) : 36) : 0;
    const headH = (pic.colTitle ? 24 : 0) + (colLabels.length > 0 ? 20 : 0);
    const frameLabH = frames.some((fr) => labRows(fr.label, 17, W - 2 * SIDE) > 1) ? 50 : 30;
    const cs = Math.min(64, (W - 2 * SIDE - lw) / C, (330 - frameLabH - headH - noteH) / R);
    const contentH = frameLabH + headH + R * cs + noteH;
    H = Math.max(220, Math.min(360, contentH + 28));
    const top = (H - contentH) / 2;
    const gx = SIDE + lw + (W - 2 * SIDE - lw - C * cs) / 2;
    const gy = top + frameLabH + headH;
    first.cells.forEach((_, j) => {
      const r = Math.floor(j / C);
      const cc = j % C;
      slotsOfGrid.push({
        j,
        x: gx + cc * cs + 2,
        y: gy + r * cs + 2,
        w: cs - 4,
        h: cs - 4,
        id: `slot${j}`,
        ids: new Set(),
        part: null,
        bar: null,
        texts: [],
      });
    });
    // ---------- parts of the grid
    slotsOfGrid.forEach((c) => {
      // every frame can name the slot; the first id found names the slot
      const named = frames.map((fr) => fr.cells[c.j]?.id).filter((id): id is string => id !== undefined);
      c.id = named[0] ?? `slot${c.j}`;
      named.forEach((id) => c.ids.add(id));
      c.part = k.part(c.id, {
        kind: 'fill',
        d: k.penFor(`s${c.j}`).rect(c.x, c.y, c.w, c.h, 8),
        fill: pal.paper,
        accFill: pal.accSee,
      });
      c.bar = k.el(
        'rect',
        { x: c.x + 4, y: c.y + c.h - 4, width: c.w - 8, height: 0, rx: 3, fill: pal.ink2, opacity: 0 },
        k.layer('shapes'),
      );
      c.texts = frames.map((fr) => {
        const v = fr.cells[c.j]?.value ?? '';
        if (!v) return null;
        const t = k.text('labels', v, { size: 17, maxW: c.w - 6, lines: 1, min: 14, own: c.id, halo: false });
        t.move(c.x + c.w / 2, c.y + c.h / 2 + t.size * 0.34, 'middle');
        return t;
      });
    });
    // titles and labels around the grid
    const mid = gx + (C * cs) / 2;
    if (pic.colTitle) {
      const t = k.text('labels', pic.colTitle, { size: 15, maxW: 150, lines: 1, min: 14, tone: 'faint' });
      t.move(mid, gy - 8 - (colLabels.length > 0 ? 20 : 0), 'middle');
    }
    colLabels.slice(0, C).forEach((s, i) => {
      const t = k.text('labels', s, { size: 14, maxW: cs - 6, lines: 1, min: 14, tone: 'faint' });
      t.move(gx + i * cs + cs / 2, gy - 7, 'middle');
    });
    if (pic.rowTitle) {
      const t = k.text('labels', pic.rowTitle, {
        size: 15,
        maxW: lw - 8,
        lines: 1,
        min: 14,
        tone: 'faint',
        anchor: 'start',
      });
      t.move(SIDE + 2, gy + (R * cs) / 2 + 5, 'start');
    }
    rowLabels.slice(0, R).forEach((s, i) => {
      const t = k.text('labels', s, { size: 14, maxW: lw - 8, lines: 1, min: 14, tone: 'faint' });
      t.move(gx - 14, gy + i * cs + cs / 2 + 5, 'middle');
    });
    frames.forEach((fr) => {
      const t = k.text('labels', fr.label, { size: 17, maxW: W - 2 * SIDE, lines: 2, min: 14, tone: 'ink' });
      t.move(W / 2, top + 17, 'middle');
      t.el.setAttribute('data-part', fr.id);
      frameLabs.push({ id: fr.id, lab: t, sw: k.swipe(t.box()) });
    });
  }

  // ---------- parts of the stack
  if (layout === 'stack') {
    stackCells.forEach((c) => {
      const pen = k.penFor(`c${c.id}`);
      c.part = k.part(c.id, {
        kind: 'fill',
        d: pen.rect(c.x, c.y, c.w, c.h, 8),
        fill: c.isNew ? pal.well : pal.paper,
        tone: toneOf(c.cell.tone),
      });
      const t = k.text('labels', c.value, { size: 17, maxW: c.w - 6, lines: 1, min: 14, own: c.id, halo: false });
      t.move(c.x + c.w / 2, c.y + c.h / 2 + t.size * 0.34, 'middle');
      c.text = t;
    });
    stackFrames.forEach((sf) => {
      const t = k.text('labels', sf.frame.label, {
        size: 15,
        maxW: W - 2 * SIDE - 4,
        lines: 2,
        min: 14,
        anchor: 'start',
        tone: 'faint',
      });
      t.move(SIDE + 2, sf.y - 7 - (t.rows - 1) * t.size * t.lh, 'start');
      // by the real box: a style whose lines are drawn thick or twice over (chalk) needs the label clear of the row's top edge
      const placed = t.box();
      const missing = placed.y + placed.height - (sf.y - 6);
      if (missing > 0) t.move(SIDE + 2, sf.y - 7 - (t.rows - 1) * t.size * t.lh - missing, 'start');
      t.el.setAttribute('data-part', sf.frame.id);
      sf.lab = t;
      sf.sw = k.swipe(t.box());
    });
  }
  const height = k.finish(H);
  // the sketch note sits in the band reserved under the content; if wide lettering leaves it no room it goes to the caption
  let noteCaption: string | null = null;
  if (sketch) {
    const boxes = [
      ...stackCells.map((c) => ({ x: c.x, y: c.y, width: c.w, height: c.h })),
      ...slotsOfGrid.map((c) => ({ x: c.x, y: c.y, width: c.w, height: c.h })),
    ];
    noteCaption = sketchNote(k, boxes, height, pic, { x: SIDE }).caption;
  }

  return {
    height,
    caption: noteCaption ?? pic.caption,
    update(w: Tween) {
      const reached = tl.reachedAt(w, F);
      const litF = (id: string): number => tl.blend(w, (s) => (at(tl.info, s).lit.has(id) ? 1 : 0));
      if (layout === 'stack') {
        stackFrames.forEach((sf, f) => {
          const lv = clamp(reached - f);
          const fl = litF(sf.frame.id);
          sf.lab?.tone(fl > 0.5 && lv > 0.5 ? 'acc' : lv > 0.5 ? 'ink' : 'faint');
          sf.sw?.set(fl * lv);
          sf.row.forEach((c) => {
            const cf = litF(c.id);
            c.part?.set(lv, cf);
            c.text?.tone(cf > 0.5 && lv > 0.5 ? 'onAcc' : lv > 0.5 ? 'ink' : 'faint');
          });
        });
        return;
      }
      const lv = clamp(reached);
      const f = Math.max(0, reached - 1); // continuous index of the frame shown
      const i0 = Math.min(F - 1, Math.floor(f));
      const i1 = Math.min(F - 1, i0 + 1);
      const tt = f - i0;
      slotsOfGrid.forEach((c) => {
        let cf = litF(c.id);
        c.ids.forEach((id) => {
          cf = Math.max(cf, litF(id));
        });
        c.part?.set(lv, cf);
        const level =
          lerp(levelFraction(at(frames, i0).cells[c.j]), levelFraction(at(frames, i1).cells[c.j]), ease(tt)) * lv;
        const bh = (c.h - 8) * level;
        const hasValues = frames.some((fr) => fr.cells[c.j]?.value !== undefined);
        c.bar?.setAttribute('y', (c.y + c.h - 4 - bh).toFixed(1));
        c.bar?.setAttribute('height', bh.toFixed(1));
        c.bar?.setAttribute('opacity', String(level > 0.01 ? (hasValues ? 0.35 : 0.78) : 0));
        c.bar?.setAttribute('fill', cf > 0.5 ? pal.ink : pal.ink2);
        c.texts.forEach((t, fi) => {
          if (!t) return;
          const o = clamp(1 - 2 * Math.abs(f - fi)) * clamp(lv * 2 - 0.5);
          t.el.setAttribute('opacity', o.toFixed(2));
          t.tone('ink');
        });
      });
      frameLabs.forEach((fl, fi) => {
        const show = reached <= 0 ? (fi === 0 ? 1 : 0) : clamp(1 - 2 * Math.abs(f - fi));
        fl.lab.el.setAttribute('opacity', show.toFixed(2));
        const lit = litF(fl.id);
        fl.lab.tone(reached <= 0 ? 'faint' : lit > 0.5 ? 'acc' : 'ink');
        fl.sw.set(lit * show);
      });
    },
    pulse: (id) => k.emphasise(id),
    audit: (scale) => k.audit(scale),
    dispose() {
      svg.replaceChildren();
    },
  };
}
