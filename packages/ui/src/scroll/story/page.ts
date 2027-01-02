import { story } from '@knowscroll/design-tokens';
import { clamp, ease, mix } from './numbers';
import type { RowKind } from './story';

/**
 * The page of a Scroll, worked out without a browser. The cover fills the first screen. Every paragraph has a place where it rests
 * to be read, and between two such places the picture moves with the thumb. The position counts paragraphs: 0 is the cover, 1 the
 * first paragraph, 1.5 half way to the second.
 */
export interface PageRow {
  readonly kind: RowKind;
  /** The height of its words as they are set. */
  readonly height: number;
  /** The words change between two shares, and the control for it needs room above them. */
  readonly shares: boolean;
  /** The height of the card under its words, a quick answer, or 0. It is a part of `height`. */
  readonly card: number;
}

export interface PageShape {
  readonly height: number;
  /** One unit of the picture, in pixels. */
  readonly unit: number;
  /** The picture stands beside the words and does not move. */
  readonly beside: boolean;
  /** What the phone itself covers at the foot of the page. */
  readonly safeBottom: number;
  /** How much of what comes next is seen under the last paragraph, with what the phone covers. 0 when nothing comes. */
  readonly peek: number;
}

export interface PlacedRow {
  readonly kind: RowKind;
  /** The room of the paragraph in the page, and where in the page its words begin. */
  readonly top: number;
  readonly room: number;
  readonly wordsTop: number;
  /** The height of its words as they are set. */
  readonly height: number;
  /** Where the ground of the picture lies while it is read, in pixels from the top of the screen. */
  readonly ground: number;
  /** The page is scrolled this far when its words can be read, and this far when the last of them has been read. */
  readonly rest: number;
  readonly leave: number;
  /** Where the page stands while it is read, one after another: only words that are taller than their band have more than one. */
  readonly stands: readonly number[];
}

export interface Page {
  readonly rows: readonly PlacedRow[];
  /** Where the words end and what comes next begins. The room of the last paragraph reaches down to it. */
  readonly end: number;
}

/** A part of the screen: from here to there. */
interface Band {
  readonly from: number;
  readonly to: number;
  readonly middle: number;
}

export const isPinned = (kind: RowKind, beside: boolean): boolean => kind === 'quote' && !beside;

/** The least room a paragraph takes, and the space above and below its words. `room-of-row` in the styles follows the same rule. */
export const roomOf = (kind: RowKind, { height, beside }: Pick<PageShape, 'height' | 'beside'>) => ({
  least: (isPinned(kind, beside) ? story.page.quote : story.page.step) * height,
  around: (story.page.between / 2) * height,
});

/** The height of the cover's own room: the first paragraph has its middle at the same place on every page. */
export const coverRoom = (height: number): number => (story.page.first - story.page.step / 2) * height;

/** Where the ground of the picture lies while a paragraph is read. It rises for a card, so that the whole card can be seen. */
function groundOf({ kind, card }: Pick<PageRow, 'kind' | 'card'>, shape: PageShape): number {
  const { height, unit, beside, safeBottom } = shape;
  const { ground } = story.page;
  if (beside) return ground.cover * height;
  const usual = (kind === 'quote' || kind === 'last' ? ground[kind] : ground.reading) * height;
  if (card === 0 || kind === 'quote') return usual;
  const under = height - card - safeBottom - 2 * story.breath - story.edge * unit;
  return Math.min(usual, Math.max(ground.least * height, under));
}

/** Where the words of a paragraph can be read. The controls stay at the end, so what is read there ends above them, a quotation too. */
export function bandOf(row: Pick<PageRow, 'kind' | 'shares' | 'card'>, shape: PageShape, isLast: boolean): Band {
  const { kind, shares } = row;
  const { height, unit, beside, safeBottom, peek } = shape;
  const { middle, ground } = story.page;
  const controls = story.controls.inset + story.controls.height + story.breath;
  const to = height - (isLast ? Math.max(peek, safeBottom) + controls : safeBottom + story.breath);
  if (beside) return { from: controls, to, middle: middle.beside * height };
  if (kind === 'quote')
    return { from: controls, to: Math.min(ground.quote * height, to), middle: middle.quote * height };
  const slider = shares ? story.share.gap + story.share.height : story.edge * unit;
  const from = groundOf(row, shape) + slider + story.breath / 2;
  return { from, to, middle: kind === 'last' ? (from + to) / 2 : middle.reading * height };
}

/** One step through tall words leaves some of what was just read on the screen. */
const STEP_SHARE = 0.75;

/** Where words of this height stand in their band. Words that are taller than it start at its top and are read on by scrolling. */
function restOf(wordsTop: number, tall: number, band: Band): Pick<PlacedRow, 'rest' | 'leave' | 'stands'> {
  const seen = band.to - band.from;
  if (tall > seen) {
    const rest = wordsTop - band.from;
    const leave = wordsTop + tall - band.to;
    const steps = Math.ceil((leave - rest) / (STEP_SHARE * seen));
    return { rest, leave, stands: Array.from({ length: steps + 1 }, (_, step) => mix(rest, leave, step / steps)) };
  }
  const rest = wordsTop - clamp(band.middle - tall / 2, band.from, band.to - tall);
  return { rest, leave: rest, stands: [rest] };
}

export function pageOf(rows: readonly PageRow[], shape: PageShape): Page {
  let top = coverRoom(shape.height);
  const placed: PlacedRow[] = [];
  for (const [index, row] of rows.entries()) {
    const { least, around } = roomOf(row.kind, shape);
    const room = Math.max(least, row.height + 2 * around);
    const wordsTop = top + (room - row.height) / 2;
    const ground = groundOf(row, shape);
    const isLast = index === rows.length - 1;
    const { kind, height } = row;
    const placedRow = { kind, top, wordsTop, height, ground, ...restOf(wordsTop, height, bandOf(row, shape, isLast)) };
    // Whatever the last words are, the page ends where they have been read: with the edge of what comes next in sight.
    top = isLast ? placedRow.leave + shape.height - shape.peek : top + room;
    placed.push({ ...placedRow, room: top - placedRow.top });
  }
  return { rows: placed, end: top };
}

/** The position at which a page stands that is scrolled this far. */
export function positionAt(page: Page, scrolled: number): number {
  let index = 0;
  let from = 0;
  for (const { rest, leave } of page.rows) {
    if (scrolled < rest) return index + clamp((scrolled - from) / (rest - from));
    index += 1;
    if (scrolled <= leave) return index;
    from = leave;
  }
  return index;
}

/** How far the page is scrolled at a position. */
export function scrolledAt(page: Page, position: number): number {
  const index = Math.floor(clamp(position, 0, page.rows.length));
  const from = page.rows[index - 1];
  const to = page.rows[index];
  if (to === undefined) return from?.rest ?? 0;
  return position === index ? (from?.rest ?? 0) : mix(from?.leave ?? 0, to.rest, position - index);
}

/** Where the ground of the picture lies, in pixels from the top of the screen. */
export function groundAt(page: Page, position: number, height: number): number {
  const at = (index: number) => page.rows[index - 1]?.ground ?? story.page.ground.cover * height;
  const index = Math.floor(position);
  const next = Math.min(index + 1, page.rows.length);
  return mix(at(index), at(next), ease(0.1, 0.9, position - index));
}

/**
 * The paragraph that is being read, counted from 0, or null while the cover is still nearer. This is the only rule for it: the
 * reading record, the kept place, a shared moment, a question and an address with an anchor all use it.
 */
export const paragraphAt = (position: number): number | null =>
  position < 0.5 ? null : Math.floor(position + 0.5) - 1;

/** The last words have been read to their end, or as good as: a thumb rarely stops at the very last pixel. */
export function isAtEnd(page: Page, scrolled: number): boolean {
  const last = page.rows.at(-1);
  return last !== undefined && scrolled >= last.leave - story.breath;
}

/** Where a place to read from is once the page has been laid again: the same stand of the same paragraph. */
export function sameStop(before: Page, scrolled: number, after: Page): number {
  const near = (stop: number) => Math.abs(stop - scrolled) < 1;
  const index = before.rows.findIndex(({ stands }) => stands.some(near));
  const stood = before.rows[index]?.stands;
  const stands = after.rows[index]?.stands;
  if (stood === undefined || stands === undefined) return scrolled;
  // The end of tall words stays their end, however many steps lead there now.
  const at = stood.findIndex(near);
  return (at === stood.length - 1 && at > 0 ? stands.at(-1) : stands[Math.min(at, stands.length - 1)]) ?? scrolled;
}

/** Where the arrow keys and the space bar go: the next place to read from, or the one before. */
export function stepFrom(page: Page, scrolled: number, way: 1 | -1): number {
  const stops = [0, ...page.rows.flatMap(({ stands }) => stands)];
  const slack = 2;
  const next =
    way === 1 ? stops.find((stop) => stop > scrolled + slack) : stops.findLast((stop) => stop < scrolled - slack);
  return next ?? scrolled;
}
