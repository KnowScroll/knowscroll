import { PICTURE_STYLE_IDS, type PictureStyle, type PictureStyleId } from '../types';
import { blueprint } from './blueprint';
import { chalk } from './chalk';
import { cutout } from './cutout';
import { engraving } from './engraving';
import { ink } from './ink';
import { mix } from './mix';
import { notebook } from './notebook';
import { riso } from './riso';
import { sketch } from './sketch';

/**
 * The picture styles. The nine ids are a closed set (the owner's library) and all nine are drawn. A style whose drawing is
 * not ported yet would be listed with `null`: `pictureStyleOf` returns `null` for it, so a caller falls back to today's
 * renderer until its file lands. Adding a style is one file in this folder plus its line here (picture README, "Styles").
 */
const REGISTRY: Readonly<Record<PictureStyleId, PictureStyle | null>> = {
  ink,
  sketch,
  blueprint,
  chalk,
  riso,
  engraving,
  cutout,
  notebook,
  mix,
};

export function isPictureStyleId(value: unknown): value is PictureStyleId {
  return typeof value === 'string' && (PICTURE_STYLE_IDS as readonly string[]).includes(value);
}

/** The style with this id, or `null` when the id is not one of the nine (or its style is not ported yet). */
export function pictureStyleOf(id: string | null | undefined): PictureStyle | null {
  return isPictureStyleId(id) ? REGISTRY[id] : null;
}

/** The ids of the styles that can be drawn now, in the order of the library. */
export function portedStyleIds(): readonly PictureStyleId[] {
  return PICTURE_STYLE_IDS.filter((id) => REGISTRY[id] !== null);
}
