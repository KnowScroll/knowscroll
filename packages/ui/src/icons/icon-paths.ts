/**
 * The export's 24 × 24 line icons, copied path for path from the v2.1 sources (stroke
 * `currentColor`, round caps and joins). `filled` shapes are painted instead of stroked. The
 * `person` glyph is not drawn in the export; it is composed from the Members icon's geometry for
 * the signed-out account button.
 */
export type IconShape =
  | { readonly kind: 'path'; readonly d: string; readonly filled?: boolean }
  | { readonly kind: 'circle'; readonly cx: number; readonly cy: number; readonly r: number; readonly filled?: boolean }
  | {
      readonly kind: 'rect';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly rx: number;
    }
  | {
      readonly kind: 'ellipse';
      readonly cx: number;
      readonly cy: number;
      readonly rx: number;
      readonly ry: number;
      readonly rotate: number;
    }
  | { readonly kind: 'polygon'; readonly points: string; readonly filled?: boolean };

const path = (d: string, filled = false): IconShape => ({ kind: 'path', d, filled });
const circle = (cx: number, cy: number, r: number, filled = false): IconShape => ({
  kind: 'circle',
  cx,
  cy,
  r,
  filled,
});

export const iconShapes = {
  // Navigation destinations.
  explore: [{ kind: 'rect', x: 3, y: 7, width: 18, height: 13, rx: 3 }, path('M8 3l4 4 4-4')],
  universe: [circle(12, 12, 3.5), { kind: 'ellipse', cx: 12, cy: 12, rx: 10, ry: 4.5, rotate: -20 }],
  talk: [path('M4 5h16v11H9l-5 4z')],
  keep: [path('M6 3h12v18l-6-4-6 4z')],
  // Direction.
  back: [path('M15 5l-7 7 7 7')],
  forward: [path('M9 5l7 7-7 7')],
  chevronUp: [path('M6 15l6-6 6 6')],
  chevronDown: [path('M6 9l6 6 6-6')],
  arrowRight: [path('M5 12h14'), path('M13 6l6 6-6 6')],
  arrowLeft: [path('M19 12H5'), path('M11 6l-6 6 6 6')],
  arrowUp: [path('M12 19V5'), path('M6 11l6-6 6 6')],
  arrowDown: [path('M12 5v14'), path('M6 13l6 6 6-6')],
  close: [path('M6 6l12 12M18 6L6 18')],
  menu: [path('M4 7h16M4 12h16M4 17h16')],
  /** A page with a column at its left: shows or hides that column. */
  sideColumn: [{ kind: 'rect', x: 3, y: 5, width: 18, height: 14, rx: 3 }, path('M9.5 5v14')],
  // Encounter actions (same order everywhere: Like · Save · Share · Ask, then More).
  like: [path('M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z')],
  save: [path('M6 3h12v18l-6-4-6 4z')],
  share: [path('M4 12v7h16v-7'), path('M12 3v12'), path('M7 8l5-5 5 5')],
  ask: [path('M4 5h16v11H9l-5 4z'), path('M10 9.2a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9'), path('M12 13.6v.1')],
  more: [circle(5, 12, 2, true), circle(12, 12, 2, true), circle(19, 12, 2, true)],
  send: [path('M4 12l16-8-6 16-3-7z')],
  shareMoment: [path('M4 12h16'), path('M8 7v10M16 7v10')],
  fullScreen: [path('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')],
  // Media.
  play: [path('M7 4l13 8-13 8z', true)],
  pause: [path('M8 5v14M16 5v14')],
  rewind: [path('M11 7l-6 5 6 5z', true), path('M19 7l-6 5 6 5z', true)],
  volume: [path('M4 9.5v5h4l5 4v-13l-5 4z'), path('M16.5 9a4 4 0 0 1 0 6'), path('M19 6.5a8 8 0 0 1 0 11')],
  volumeOff: [path('M4 9.5v5h4l5 4v-13l-5 4z'), path('M17 9.5l4.5 5M21.5 9.5l-4.5 5')],
  reel: [path('M7 4l13 8-13 8z', true)],
  scroll: [path('M5 6h14M5 12h14M5 18h9')],
  // The call before a part of a thread: a target.
  callIt: [circle(12, 12, 8.5), circle(12, 12, 4), circle(12, 12, 1, true)],
  // To read the next part of a thread.
  book: [path('M3.5 5.5c3-1 6-1 8.5 1v13c-2.5-2-5.5-2-8.5-1z'), path('M20.5 5.5c-3-1-6-1-8.5 1v13c2.5-2 5.5-2 8.5-1z')],
  // Status.
  check: [path('M5 12.5l4.5 4.5L19 7')],
  spinner: [path('M12 3a9 9 0 0 1 9 9')],
  retry: [path('M20 12a8 8 0 1 1-2.3-5.7'), path('M20 4v5h-5')],
  clock: [circle(12, 12, 9), path('M12 7v5l3 2')],
  offline: [path('M3 3l18 18'), path('M7 18H6a4 4 0 0 1-.6-8'), path('M10.5 6.2A6 6 0 0 1 18 10a4 4 0 0 1 2 7')],
  // A wifi fan with a slash (Universe "Offline"), and the eight-spoke spark of a quiet notice (Universe "Notice").
  wifiOff: [
    path(
      'M2 8.8a15 15 0 0 1 4.2-2.6M9.6 5.3A15 15 0 0 1 22 8.8M5 12.9a10 10 0 0 1 3.5-2.3M14.5 10.3A10 10 0 0 1 19 12.9M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M3 3l18 18',
    ),
  ],
  spark: [path('M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6')],
  // Two sliders: the orbit dial's filters.
  filter: [path('M4 7h9M17 7h3M4 17h3M11 17h9'), circle(15, 7, 2), circle(9, 17, 2)],
  alert: [circle(12, 12, 9), path('M12 7v6M12 16.5v.1')],
  info: [circle(12, 12, 9), path('M12 8v5M12 16v.1')],
  // Semantics.
  hypothetical: [path('M6 3v18'), path('M6 14c0-5 12-3 12-9')],
  corrected: [path('M4 20h4L19 9l-4-4L4 16z')],
  lock: [{ kind: 'rect', x: 5, y: 11, width: 14, height: 10, rx: 2 }, path('M8 11V8a4 4 0 0 1 8 0v3')],
  shield: [path('M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6z')],
  smile: [circle(12, 12, 9), path('M8.5 14.2c1.8 2.4 5.2 2.4 7 0M9 9.6v.2M15 9.6v.2')],
  plus: [path('M12 5v14M5 12h14')],
  minus: [path('M5 12h14')],
  search: [circle(11, 11, 7), path('M20 20l-4-4')],
  link: [
    path('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1'),
    path('M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'),
  ],
  list: [path('M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01')],
  person: [circle(12, 8, 3.5), path('M5 20c.9-3.5 3.6-5.5 7-5.5s6.1 2 7 5.5')],
  // Talk v-3: asking somebody else in, and who can read what.
  personAdd: [circle(9.5, 8, 3.5), path('M2.5 20c.9-3.5 3.6-5.5 7-5.5s6.1 2 7 5.5'), path('M19 8.5v6M16 11.5h6')],
  eye: [path('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z'), circle(12, 12, 3)],
  // The play layer's spark (the V3 Scrolls dock and reveal); the v2.1 export has no star.
  star: [path('M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3-5.6-3.1-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z', true)],
  // The V3 Ask pill's four-point sparkle (G1, P3): the dock's Ask about this.
  sparkle: [path('M12 3l1.9 6.1L20 11l-6.1 1.9L12 19l-1.9-6.1L4 11l6.1-1.9z', true)],
  // Scroll blocks (E03 Copy): from the export's copy icon.
  copy: [{ kind: 'rect', x: 8, y: 8, width: 12, height: 12, rx: 2 }, path('M16 8V4H4v12h4')],
  // Talk (T3): answering a message, and reporting one.
  reply: [path('M9 6L4 11l5 5'), path('M4 11h9a7 7 0 0 1 7 7v1')],
  flag: [path('M5 21V4'), path('M5 4h12l-2.5 4.5L17 13H5')],
  // Talk v-3: starting a thread, a chat's notifications, and the two ways out of it.
  branch: [circle(6, 5.5, 2), circle(6, 18.5, 2), circle(18, 8, 2), path('M6 7.5v9M18 10c0 4-4 5-12 6.5')],
  // What a room adds to a message's menu: ask a resident about it, the other side, a challenge, and Useful.
  mention: [circle(12, 12, 3.8), path('M15.8 8.5v5a2.6 2.6 0 0 0 5.2 0V12a9 9 0 1 0-3.6 7.2')],
  swap: [path('M7 7h12l-3.5-3.5M17 17H5l3.5 3.5')],
  question: [circle(12, 12, 8.5), path('M9.6 9.6a2.5 2.5 0 1 1 4 2c-.9.6-1.6 1.1-1.6 2.2M12 16.6v.1')],
  thumb: [
    path('M7.5 11v9H4.5v-9z'),
    path('M7.5 11l3.5-7c1.6 0 2.5 1 2.2 2.6L12.6 10H18a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7.5'),
  ],
  bell: [path('M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z'), path('M10 20.5a2 2 0 0 0 4 0')],
  bellOff: [path('M6 16.5V11a6 6 0 0 1 9.3-5M18 10.5v6l1.5 2H8'), path('M10 20.5a2 2 0 0 0 4 0M3.5 3.5l17 17')],
  leave: [path('M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14'), path('M10 8l-4 4 4 4M6 12h10')],
  block: [circle(12, 12, 8.5), path('M6 6l12 12')],
  // The Feed's vote (v3 R-8b): up only.
  up: [path('M12 19V6'), path('M6 11.5l6-6 6 6')],
  // The room's channel list (Rooms v6, V5_P02): a channel (#), the Feed, Watch together, a debate and a pin.
  hash: [path('M4 9h16M4 15h16M10 3L8 21M16 3l-2 18')],
  find: [circle(12, 12, 9), path('M15.5 8.5l-2 5-5 2 2-5z')],
  /** A private room: a house with a door. */
  house: [path('M4 20V9l8-5 8 5v11'), path('M9.5 20v-5.5h5V20')],
  /** Two people who read the same things. */
  meet: [circle(8, 12, 4.5), circle(16, 12, 4.5)],
  tv: [path('M3 7h18v13H3z'), path('M8 2l4 5 4-5')],
  scales: [path('M12 3v18M7 21h10M4 7h16M4 7l-3 7a3 3 0 0 0 6 0zM20 7l-3 7a3 3 0 0 0 6 0z')],
  pin: [path('M12 17v5M9 3h6l-1 6 4 4H6l4-4z')],
} as const satisfies Record<string, readonly IconShape[]>;

export type IconName = keyof typeof iconShapes;

/** Icons that switch to a filled glyph when their control is pressed (Like, Save). */
export const fillWhenPressed: ReadonlySet<IconName> = new Set<IconName>(['like', 'save']);
