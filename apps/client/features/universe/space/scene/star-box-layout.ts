/**
 * The trial look's stars: five periodic boxes of stars round the camera, after the design prototype's (`Universe.dc.html`
 * `BOX`, Round 7.3). Box `j` is a cube of side `2400 · 6^j` holding 2,400 stars; the view draws the one or two the camera's
 * distance asks for, each star wrapped into its box round the camera. This file is the layout alone (no three.js), shared by
 * the scene that draws the boxes (`sky-boxes.ts`) and the voyage that feeds them (`voyage/star-boxes.ts`).
 *
 * The lengths are the prototype's own units ("mock units"): the voyage maps the product's camera into them.
 */

/** How many boxes there are. */
export const BOX_COUNT = 5;
/** How many stars each holds. */
export const STARS_PER_BOX = 2400;
/** The side of the nearest box, and how many times larger each next one is. */
export const FIRST_BOX_SIDE = 2400;
export const BOX_GROWTH = 6;

/** The side of box `index` (0 to {@link BOX_COUNT} - 1), in mock units. */
export const boxSide = (index: number): number => FIRST_BOX_SIDE * BOX_GROWTH ** index;

/** A box with less weight than this is not drawn at all (the prototype skips it). */
export const BOX_SKIPPED_BELOW = 0.03;
