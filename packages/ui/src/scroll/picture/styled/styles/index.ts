import { PICTURE_STYLE_IDS, type PictureStyle, type PictureStyleId } from '../types';
import { ink } from './ink';
import { mix } from './mix';
import { sketch } from './sketch';

/**
 * The picture styles. The nine ids are a closed set (the owner's library); a style whose drawing is not ported yet is
 * listed with `null` and `pictureStyleOf` returns `null` for it, so a caller falls back to today's renderer until its
 * file lands. Adding a style is one file in this folder plus its line here (picture README, "Styles").
 */
const REGISTRY: Readonly<Record<PictureStyleId, PictureStyle | null>> = {
  ink,
  sketch,
  blueprint: null,
  chalk: null,
  riso: null,
  engraving: null,
  cutout: null,
  notebook: null,
  mix,
};

export function isPictureStyleId(value: unknown): value is PictureStyleId {
  return typeof value === 'string' && (PICTURE_STYLE_IDS as readonly string[]).includes(value);
}

/** The style with this id, or `null` when it is not ported yet (or the id is not one of the nine). */
export function pictureStyleOf(id: string | null | undefined): PictureStyle | null {
  return isPictureStyleId(id) ? REGISTRY[id] : null;
}

/** The ids of the styles that can be drawn now, in the order of the library. */
export function portedStyleIds(): readonly PictureStyleId[] {
  return PICTURE_STYLE_IDS.filter((id) => REGISTRY[id] !== null);
}
