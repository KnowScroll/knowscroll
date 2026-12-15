import type { Spot } from '../motion';
import { REACTION_KINDS, type ReactionKind } from './reaction-kinds';

/** A rectangle in the window, from its top left corner. */
export interface WindowRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The pill of five reactions, as the boards draw it. */
export const pickerLook = { choice: 54, smallest: 44, between: 4, sides: 10, ends: 7, lift: 20, grow: 1.32 } as const;
/** The least space between the menu and the edge of the window, and between its three parts. */
const edge = 12;
const apart = 12;
/** The card with the actions. */
const menuWide = 270;
/** What the lifted reaction and its name need above the pill. */
const headroom = 40;

export interface PickerPlace {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** One reaction's round target. */
  readonly size: number;
}

export interface HoldPlace {
  readonly message: { readonly top: number; readonly maxHeight: number };
  readonly picker: PickerPlace;
  readonly menuTop: number;
  readonly menuLeft: number;
  readonly menuWidth: number;
  /** Less than its own height where the window is too low for all of it: then it scrolls. */
  readonly menuHeight: number;
}

const between = (least: number, value: number, most: number): number => Math.max(least, Math.min(value, most));

/**
 * Where a held message, its reactions and its actions stand. The message stays where it is; it moves only as far as
 * the window needs for the reactions above it and the actions under it, and a very tall one is cut.
 */
export function holdPlace(options: {
  readonly message: WindowRect;
  readonly window: { readonly width: number; readonly height: number };
  readonly safe: { readonly top: number; readonly bottom: number };
  readonly menuHeight: number;
  /** False where nothing can be said any more: there are only actions. */
  readonly reactions: boolean;
  readonly align: 'start' | 'end';
}): HoldPlace {
  const { message, window, safe, menuHeight, reactions, align } = options;
  const { choice, smallest, between: gap, sides, ends } = pickerLook;
  const room = window.width - 2 * edge - 2 * sides - 4 * gap;
  const size = between(smallest, Math.floor(room / 5), choice);
  const width = 5 * size + 4 * gap + 2 * sides;
  const height = size + 2 * ends;

  const highest = safe.top + edge + (reactions ? headroom + height + apart : 0);
  const lowestEnd = window.height - safe.bottom - edge - menuHeight - apart;
  const maxHeight = Math.min(message.height, Math.max(smallest, lowestEnd - highest));
  const top = between(highest, message.y, Math.max(highest, lowestEnd - maxHeight));

  const wanted = align === 'start' ? message.x : message.x + message.width - width;
  const left = between(edge, wanted, Math.max(edge, window.width - edge - width));
  const menuTop = top + maxHeight + apart;
  const menuWidth = Math.min(menuWide, window.width - 2 * edge);
  const menuWanted = align === 'start' ? message.x : message.x + message.width - menuWidth;
  return {
    message: { top, maxHeight },
    picker: { left, top: top - apart - height, width, height, size },
    menuTop,
    menuLeft: between(edge, menuWanted, window.width - edge - menuWidth),
    menuWidth,
    menuHeight: Math.min(menuHeight, Math.max(smallest, window.height - safe.bottom - edge - menuTop)),
  };
}

/** The reaction a finger is on. It counts from where a lifted one is drawn down to the message, but not on the message. */
export function reactionAt(point: Point, picker: PickerPlace): ReactionKind | undefined {
  const { between: gap, sides } = pickerLook;
  if (point.y < picker.top - headroom || point.y >= picker.top + picker.height + apart) return undefined;
  const along = point.x - picker.left - sides + gap / 2;
  return along < 0 ? undefined : REACTION_KINDS[Math.floor(along / (picker.size + gap))];
}

/** Where a picked reaction is drawn when it sets off: lifted, and bigger. */
export function pickerSpot(kind: ReactionKind, picker: PickerPlace): Spot {
  const { between: gap, sides, ends, lift, grow } = pickerLook;
  const size = (picker.size - 10) * grow;
  const middle = picker.left + sides + REACTION_KINDS.indexOf(kind) * (picker.size + gap) + picker.size / 2;
  return { x: middle - size / 2, y: picker.top + ends + picker.size / 2 - lift - size / 2, size };
}
