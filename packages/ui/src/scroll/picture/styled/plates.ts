import { useSyncExternalStore } from 'react';
import type { Picture } from '@knowscroll/scroll-model';
import { canonicalJson } from '../../model';
import { clamp } from './util';

/**
 * What the styled engine knows of a picture's plate once it has drawn it: how tall the drawing chose to be (the plate is
 * always 360 units wide, `height` tall, 220 to 360), and the least scale it can be shown at with every label readable.
 * Both are properties of the drawing, never of a state: a picture is built once for all of its states, so the plate does
 * not change height while a held picture moves. They depend on the picture, the style and the reader's text size, so a
 * session remembers them (`rememberPlate`) and a figure that appears later, or again (a Scroll opened after its cover, a
 * hold laid flat and pinned again), is sized exactly at its first paint instead of waiting to be drawn.
 */

/** The width of every plate, in the units the drawers work in. */
export const PLATE_WIDTH = 360;

/**
 * A drawing is never scaled beyond this: a plate wider than 540 px keeps the drawing at one and a half times its own size, so
 * its 14-unit labels stay near the page's own text size (about 21 px) on a desktop instead of growing to 26 px or more.
 */
const MAX_SCALE = 1.5;

/**
 * The scale (screen px per plate unit) a drawing `height` units tall is shown at in a space `width` px wide and `room` px
 * tall: as wide as the space, never over `MAX_SCALE`, and no taller than the room. This is the one rule for a figure's
 * height: a styled figure is `height * plateScale(...)` px tall, so it takes the drawing's natural height at its width
 * unless the room is shorter, and then the drawing is shown smaller (and not at all if its labels would then be too small).
 */
export function plateScale(height: number, width: number, room: number): number {
  return Math.min(MAX_SCALE, width / PLATE_WIDTH, room / height);
}

/** A plate that was drawn, or a picture the engine could not draw (it falls back to today's renderer). */
export type Plate =
  | {
      readonly drawn: true;
      /** The drawing's own height in plate units (the width is `PLATE_WIDTH`). */
      readonly height: number;
      /** The smallest scale (screen px per unit) at which every label is at least the size floor. */
      readonly needScale: number;
      /** The words under the drawing: the picture's caption, plus a note a kind moved off the plate. */
      readonly caption: string | undefined;
    }
  | { readonly drawn: false };

const jsonOfPicture = new WeakMap<Picture, string>();

/** What names a plate: the picture's content (ids are only unique inside a document), the style and the text size. */
export function plateKey(picture: Picture, styleId: string, textScale: number): string {
  let json = jsonOfPicture.get(picture);
  if (json === undefined) {
    json = canonicalJson(picture);
    jsonOfPicture.set(picture, json);
  }
  return `${styleId}/${textScale}/${json}`;
}

/** How many plates a session remembers; the oldest is forgotten first. */
const REMEMBERED = 256;

const known = new Map<string, Plate>();
const listeners = new Set<() => void>();
let version = 0;

const same = (a: Plate | undefined, b: Plate): boolean =>
  a !== undefined &&
  a.drawn === b.drawn &&
  (!a.drawn || !b.drawn || (a.height === b.height && a.needScale === b.needScale && a.caption === b.caption));

/** The plate remembered for a key, if the engine has drawn (or failed to draw) that picture in this session. */
export function plateOf(key: string): Plate | undefined {
  return known.get(key);
}

/** Remembers what the engine found; everything that sized a figure from the plate is told when it changed. */
export function rememberPlate(key: string, plate: Plate): void {
  if (same(known.get(key), plate)) return;
  known.delete(key);
  known.set(key, plate);
  if (known.size > REMEMBERED) {
    const oldest = known.keys().next();
    if (oldest.done !== true) known.delete(oldest.value);
  }
  version += 1;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Re-renders its caller whenever a plate is remembered or changes, and returns a number that says so. A reader that
 * decides from plates (a hold pins only where its drawing can be read in the room it has) calls it once at the top. With
 * no styled picture nothing is ever remembered, so nothing re-renders.
 */
export function usePlatesVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
}

/**
 * A guess at a drawing's height before it has been drawn, from what the kind's layout tends to choose (the drawers
 * measure real text, so only the drawing knows). It sizes a figure's first paint when nothing is remembered; the drawn
 * height replaces it, once.
 */
export function provisionalHeight(picture: Picture): number {
  switch (picture.kind) {
    case 'cycle': {
      const n = picture.items.length;
      return n <= 4 ? 330 : n <= 6 ? 309 : 300;
    }
    case 'flow':
      return clamp(picture.steps.length * 80 + 20, 220, 360);
    case 'statement':
      return 236;
    case 'grid':
    case 'chart':
    case 'plan':
    case 'curve':
    case 'scatter':
      return 344;
    case 'timeline':
      return 330;
    case 'links':
    case 'slots':
    case 'exchange':
    case 'amounts':
      return 300;
  }
}

/** Forgets everything remembered (a test starts clean). */
export function forgetPlates(): void {
  known.clear();
  version += 1;
  listeners.forEach((listener) => listener());
}
