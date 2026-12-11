import type { Picture, PictureKind } from '@knowscroll/scroll-model';

/** The kinds the styled engine has a drawer for. */
const STYLED_KINDS: ReadonlySet<PictureKind> = new Set<PictureKind>([
  'statement',
  'flow',
  'cycle',
  'grid',
  'chart',
  'curve',
  'scatter',
  'timeline',
  'links',
  'slots',
  'exchange',
  'amounts',
]);

/**
 * Whether the styled engine has a drawer for a picture's kind. A `plan` has none: it is always drawn by today's
 * renderer, whatever style is asked for. (Kept apart from the drawers so a
 * caller that only asks does not load them.)
 */
export function canDrawStyled(picture: Picture): boolean {
  return STYLED_KINDS.has(picture.kind);
}
