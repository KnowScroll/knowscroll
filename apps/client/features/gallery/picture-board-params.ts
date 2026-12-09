import { PICTURE_STYLE_IDS, type PictureStyleId } from '@knowscroll/ui';
import { first, type Raw } from './gallery-params';

/** What the Folio gallery reads from its address about picture styles (`/gallery-folio`). */
export interface PictureBoardParams {
  /** `style=<id>`: draw the pictures in this picture style. Anything but one of the nine ids is no style. */
  readonly style: PictureStyleId | undefined;
  /** `board=pictures`: the pictures board (every sample picture of the fixture) instead of a reader. */
  readonly board: boolean;
  /** `live=1`: one plate per sample, held where `window.__ksPictures.show` puts it, for the browser check. */
  readonly live: boolean;
}

/** Reads `style`, `board` and `live`. Anything else falls back to the default (no style, no board). */
export function readPictureBoardParams(raw: Raw): PictureBoardParams {
  const style = first(raw['style']);
  return {
    style: PICTURE_STYLE_IDS.find((id) => id === style),
    board: first(raw['board']) === 'pictures',
    live: first(raw['live']) === '1',
  };
}
