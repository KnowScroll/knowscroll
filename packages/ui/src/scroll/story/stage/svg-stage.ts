import { fontFamily } from '@knowscroll/design-tokens';
import { pictureAt, prepareStaging, STAGE_WIDTH, type Staging } from '@knowscroll/scroll-model/stage';
import { drawPicture, isPaleAtTop } from '@knowscroll/scroll-stage';
import { SvgPen } from '@knowscroll/scroll-stage/svg';
import { MORE_ART } from '@knowscroll/scroll-stage/more-things';
import type { PictureView } from './view';

interface SvgSize {
  readonly unit: number;
  readonly height: number;
  readonly titleEnds: number | null;
}

/** Writes the picture of a Scroll as SVG, for phones: they have no canvas. `height` and `ground` are pixels, `unit` turns them into units. */
export interface SvgStage {
  readonly write: (view: PictureView, size: SvgSize) => string;
}

const fonts = { display: fontFamily.display, text: fontFamily.text };

export function createSvgStage(staging: Staging): SvgStage {
  const prepared = prepareStaging(staging);
  return {
    write({ position, share, ground, time }, { unit, height, titleEnds }) {
      const pen = new SvgPen(fonts);
      const above = ground / unit;
      drawPicture(pen, pictureAt(prepared, position, share), { above, titleEnds, time, more: MORE_ART });
      return pen.toString(STAGE_WIDTH, height / unit, above);
    },
  };
}

/** Tells whether the top of the picture is pale at a position; 0 is the cover. */
export function paleTopOf(staging: Staging): (position: number) => boolean {
  const prepared = prepareStaging(staging);
  return (position) => isPaleAtTop(pictureAt(prepared, position));
}

export { describeStaging } from '@knowscroll/scroll-model/stage';
