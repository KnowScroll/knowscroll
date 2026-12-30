import { pictureAt, prepareStaging, STAGE_WIDTH, type StageFrame, type Staging } from '@knowscroll/scroll-model/stage';
import { drawPicture } from '@knowscroll/scroll-stage';
import { SvgPen } from '@knowscroll/scroll-stage/svg';
import { MORE_ART } from '@knowscroll/scroll-stage/more-things';
import { SHARE_PICTURE_SIZE } from '../public/sharing.js';
import { photograph, PICTURE_FONTS, type StillSettings } from './photographer.js';

const { width: WIDTH, height: HEIGHT } = SHARE_PICTURE_SIZE;
/** The reader's picture, in stage units: this much above the ground, and a strip of the ground below it. */
const DRAWN = { above: 380, height: 440 } as const;
const DRAWN_WIDTH = Math.round((STAGE_WIDTH / DRAWN.height) * HEIGHT);

/** The title's column beside the drawing. */
const COLUMN = { left: 64, right: 28, top: 56 } as const;
const COLUMN_WIDTH = WIDTH - DRAWN_WIDTH - COLUMN.left - COLUMN.right;
const COLUMN_HEIGHT = HEIGHT - 2 * COLUMN.top;
const TITLE_SIZES = [104, 96, 88, 80, 72, 64, 56, 48] as const;
const LEAST_TITLE = 40;
const LINE = 1;
/** A letter of the heavy face is at most about this wide, as a share of its size. */
const LETTER = 0.56;

export interface PicturedScroll {
  readonly title: string;
  readonly staging: Staging;
}
export type PhotographForLinks = (scroll: PicturedScroll) => Promise<Buffer>;

/** The title is the only thing to read. A cover never has the big number; the names that stand on the ground, on a map and on a signboard stay in the Scroll. */
function withoutWords(frame: StageFrame): StageFrame {
  switch (frame.kind) {
    case 'scene':
      return { ...frame, label: null, things: frame.things.map((thing) => ({ ...thing, sign: '' })) };
    case 'map':
      return { ...frame, names: [], ring: frame.ring && { ...frame.ring, words: { ...frame.ring.words, text: '' } } };
    case 'sketch':
      return { ...frame, names: [] };
  }
}

/** Lines of a title when no word is broken. */
function linesAt(words: readonly string[], size: number): number {
  const most = COLUMN_WIDTH / (LETTER * size);
  let lines = 1;
  let used = 0;
  for (const word of words) {
    if (word.length > most) return Number.POSITIVE_INFINITY;
    const next = used === 0 ? word.length : used + 1 + word.length;
    if (next > most) lines += 1;
    used = next > most ? word.length : next;
  }
  return lines;
}

/** The largest size at which the whole title stands in its column. */
export function titleSizeOf(title: string): number {
  // A line may also end after a hyphen.
  const words = title.split(/\s+|(?<=-)/u);
  return TITLE_SIZES.find((size) => linesAt(words, size) * size * LINE <= COLUMN_HEIGHT) ?? LEAST_TITLE;
}

const escaped = (words: string): string => words.replace(/[&<>"']/gu, (letter) => `&#${String(letter.charCodeAt(0))};`);

/** The cover, wide: the title beside the first picture, as the reader shows them on a wide screen. Pure. */
export function sharePageOf({ title, staging }: PicturedScroll): { readonly style: string; readonly body: string } {
  const pen = new SvgPen(PICTURE_FONTS);
  const cover = pictureAt(prepareStaging(staging), 0);
  drawPicture(
    pen,
    { ...cover, under: withoutWords(cover.under), over: null },
    { above: DRAWN.above, titleEnds: null, time: 0, more: MORE_ART },
  );
  const style = [
    'body{margin:0;background:#14120D}',
    `.drawing{position:absolute;right:0;top:0;width:${String(DRAWN_WIDTH)}px;height:${String(HEIGHT)}px}`,
    '.drawing svg{display:block;width:100%;height:100%}',
    `h1{position:absolute;left:${String(COLUMN.left)}px;top:0;width:${String(COLUMN_WIDTH)}px;height:${String(HEIGHT)}px;margin:0;`,
    'display:flex;align-items:center;color:#FBF6E9;letter-spacing:-.02em;overflow-wrap:anywhere;text-wrap:balance;',
    `font:800 ${String(titleSizeOf(title))}px/${String(LINE)} "${PICTURE_FONTS.display}"}`,
  ].join('');
  const svg = pen.toString(STAGE_WIDTH, DRAWN.height, DRAWN.above);
  return { style, body: `<div class="drawing">${svg}</div><h1><span>${escaped(title)}</span></h1>` };
}

/** Photographs the cover once more, for the preview that other apps show of a public link (D-533). */
export function makePhotographForLinks(settings: StillSettings): PhotographForLinks {
  return async (scroll) => {
    const [jpeg] = await photograph(settings, { ...SHARE_PICTURE_SIZE, scale: 1 }, [sharePageOf(scroll)]);
    if (jpeg === undefined) throw new Error('SHARE_PICTURE_MISSING');
    return jpeg;
  };
}
