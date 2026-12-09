import type { Picture } from '@knowscroll/scroll-model';

/**
 * Whether the styled engine has a drawer for a picture's kind. A `plan` has none: it is always drawn by today's
 * renderer, whatever style is asked for. (Kept apart from the drawers so a caller that only asks does not load them.)
 */
export function canDrawStyled(picture: Picture): boolean {
  return picture.kind !== 'plan';
}
