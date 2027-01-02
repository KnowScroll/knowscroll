import { createHash } from 'node:crypto';
import { pictureAt, prepareStaging, STAGE_WIDTH, type Staging } from '@knowscroll/scroll-model/stage';
import { drawPicture } from '@knowscroll/scroll-stage';
import { SvgPen } from '@knowscroll/scroll-stage/svg';
import { MORE_ART } from '@knowscroll/scroll-stage/more-things';
import type { Eyes, Still } from '../production/story/index.js';
import { photograph, PICTURE_FONTS, type StillSettings } from './photographer.js';

/** The part of a phone's screen the picture has: this much above the ground, and a strip of the ground below it. */
const ABOVE = 380;
const HEIGHT = 440;
const SIZE = { width: STAGE_WIDTH, height: HEIGHT, scale: 1.25 } as const;
const STYLE = 'body{margin:0;background:#14120D}svg{display:block}';

/** The picture of each beat that is not a quotation, as the reader sees it when the paragraph is in the middle of the screen. Pure. */
export function drawingsOf(staging: Staging): readonly { readonly paragraph: string; readonly svg: string }[] {
  const prepared = prepareStaging(staging);
  return staging.stages
    .flatMap((stage) =>
      stage.beats.map((beat) => ({ paragraph: beat.p, quotes: 'shot' in beat && beat.shot === 'quote' })),
    )
    .flatMap(({ paragraph, quotes }, index) => {
      if (quotes) return [];
      const pen = new SvgPen(PICTURE_FONTS);
      // Position 0 is the cover, so the first beat is at 1. No motion, and a slider where it starts.
      drawPicture(pen, pictureAt(prepared, index + 1), { above: ABOVE, titleEnds: null, time: 0, more: MORE_ART });
      return [{ paragraph, svg: pen.toString(STAGE_WIDTH, HEIGHT, ABOVE) }];
    });
}

const hashOf = (svg: string): string => createHash('sha256').update(svg).digest('hex');

/**
 * Draws the pictures of a story for the one who checks them (D-525): with the pen and the fonts of the app, so what is judged is what the reader
 * gets. The browser only turns the SVG into a photograph. It starts for one staging, runs no script and reaches no host.
 *
 * The same drawing is photographed once and kept as long as this function, which is made anew for each story (some 30 pictures). The making knows a picture by the hash of its drawing: even with one
 * painter one photograph in a hundred differs by a few dots.
 */
export function makeStoryStills(settings: StillSettings): Eyes['draw'] {
  const taken = new Map<string, string>();
  return async (staging): Promise<readonly Still[]> => {
    const drawings = drawingsOf(staging);
    const fresh = drawings.filter(({ svg }) => !taken.has(svg));
    if (fresh.length > 0) {
      const jpegs = await photograph(
        settings,
        SIZE,
        fresh.map(({ svg }) => ({ style: STYLE, body: svg })),
      );
      jpegs.forEach((jpeg, index) => {
        const drawing = fresh[index];
        if (drawing !== undefined) taken.set(drawing.svg, jpeg.toString('base64'));
      });
    }
    return drawings.map(({ paragraph, svg }) => ({ paragraph, jpeg: taken.get(svg) ?? '', drawing: hashOf(svg) }));
  };
}
