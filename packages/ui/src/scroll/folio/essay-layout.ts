import { spacing, type Breakpoint } from '@knowscroll/design-tokens';
import type { Plate } from '../picture';

/** A tablet or a desktop: the essay is a centred column at the reading measure. */
export function isWide(breakpoint: Breakpoint): boolean {
  return breakpoint === 'tablet' || breakpoint === 'desktop';
}

/** The least width of the reader for a held figure to sit beside its beats rather than above them. */
const BESIDE_WIDTH = 900;

/**
 * Whether a held figure sits beside its beats: only where the reader itself is wide enough for a column of text and the
 * figure (a desktop next to a thread's side panel is not), whatever the screen's breakpoint.
 */
export function holdsBeside(readerWidth: number): boolean {
  return readerWidth >= BESIDE_WIDTH;
}

/**
 * A figure's height: big enough to read a picture, small enough that a held figure leaves room to read under it (a
 * pinned figure plus about twelve lines of text on a phone, folio README 5.3). Beside the text on a wide screen it can
 * be taller.
 */
export function figureHeightFor(viewportHeight: number, wide: boolean): number {
  const share = wide ? 0.44 : 0.34;
  const [least, most] = wide ? [260, 380] : [190, 300];
  const height = Math.min(most, Math.max(least, viewportHeight * share));
  // On a short screen (a phone held sideways) a figure never takes more than three quarters of it.
  return Math.round(viewportHeight > 0 ? Math.min(height, viewportHeight * 0.75) : height);
}

/**
 * Whether a hold can pin and still leave room to read (folio README 5.3): above the text on a phone a pinned figure
 * takes at most about half the screen; beside it on a wide screen, most of its height. Text at 150 % or more stacks
 * instead, as does a phone held sideways: each beat is then followed by its own figure.
 */
export function canPinHolds(viewportHeight: number, figureHeight: number, wide: boolean, textScale: number): boolean {
  if (textScale >= 1.5) return false;
  return figureHeight <= viewportHeight * (wide ? 0.8 : 0.45);
}

/**
 * The band of the viewport where a beat counts as on screen, as insets from its top and bottom (D-135 measured a stop
 * that filled the screen; an essay shows several beats at once). The band starts under where a held figure pins, so a
 * beat hidden behind the figure is never counted, and stops short of the bottom, where a beat has only just appeared.
 * Fewer beats count at once than the whole viewport would allow; the server's rule for what was read is unchanged.
 */
export function readingBandOf(viewportHeight: number): { readonly top: number; readonly bottom: number } {
  return { top: Math.round(viewportHeight * 0.42), bottom: Math.round(viewportHeight * 0.12) };
}

/** The "Text" chip's height, and the strip along the foot of a figure's plate it sits in (the chip, with air around it). */
export const CHIP_HEIGHT = 32;
export const FIGURE_CHIP_ROOM = CHIP_HEIGHT + spacing[2];

/**
 * Where a styled picture's figure sits. A styled drawing takes its own height (the drawing's natural height at the
 * figure's width, then its caption) instead of the box `figureHeightFor` gives every figure, and these are the bounds of
 * that, by place: an `inline` figure (after its beat, the end plate) never takes more than three quarters of the screen,
 * as for every figure; a `held` one, pinned, never more than the room `canPinHolds` leaves to read in (about
 * 45 % of a phone, 80 % beside the beats).
 */
export type FigurePlace = 'inline' | 'held';

/**
 * The most height, in px, a styled figure's drawing and caption may take together (its chip strip excluded) where it
 * sits. With no screen measured yet (0), nothing limits it, so a drawing is never judged too small before the reader
 * has laid out.
 */
export function styledFigureMost(viewportHeight: number, place: FigurePlace, beside: boolean): number {
  if (viewportHeight <= 0) return Number.POSITIVE_INFINITY;
  const share = place === 'inline' ? 0.75 : beside ? 0.8 : 0.45;
  return Math.max(0, Math.floor(viewportHeight * share) - FIGURE_CHIP_ROOM);
}

/** The lines a caption may take under a drawing, and what a line and the air round them cost at body-small (15 px type, 22 px line). */
const CAPTION_LINES = 3;
const CAPTION_LINE = 22;
const CAPTION_AIR = spacing[2] * 2;
/**
 * A character of the reading face at body-small, in px, a little wider than the average (about 7.6): a caption's lines are
 * counted, not laid out, and counting one too many is safe where counting one too few would not be (a hold that pinned on
 * the strength of it would find its drawing too small once the caption was set).
 */
const CAPTION_CHAR = 8.2;

/**
 * About how tall a caption is under a drawing `width` px wide at the reader's text size: its lines (never over three) and
 * the air round them. Only a guess to budget with (the caption is set by the browser); 0 for no caption.
 */
export function captionRoomFor(caption: string | undefined, width: number, textScale = 1): number {
  if (caption === undefined || caption === '') return 0;
  const perLine = Math.max(8, Math.floor((width - spacing[3] * 2) / (CAPTION_CHAR * textScale)));
  const lines = Math.min(CAPTION_LINES, Math.ceil(caption.length / perLine));
  return Math.ceil(lines * CAPTION_LINE * textScale) + CAPTION_AIR;
}

/** What a figure keeps in hand over the least height its drawing is readable at, for rounding. */
const FIT_MARGIN = 2;

/**
 * Whether a styled figure can sit in `most` px of height with a caption of `captionRoom` and still be read: a drawing
 * can be shown no smaller than the scale at which its smallest label is still the least comfortable size. Where
 * it cannot (a tall drawing in the room a pinned figure has), the figure does not pin: its hold lies flat, each beat
 * followed by the figure in the room an inline figure has. A picture not drawn yet, or one the engine could not draw
 * (today's renderer, which keeps its box), is not asked: nothing is known to say no.
 */
export function styledFigureFits(plate: Plate | undefined, most: number, captionRoom: number): boolean {
  if (plate === undefined || !plate.drawn) return true;
  return most - captionRoom >= Math.ceil(plate.needScale * plate.height) + FIT_MARGIN;
}
