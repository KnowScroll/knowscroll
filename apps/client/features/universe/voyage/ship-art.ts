/**
 * The rocket's art, as the prototype draws it (`Universe.dc.html`, `SHIP` line 869 and `drawShip` lines 870-875): six
 * paths on a 60 x 60 board, a band and a porthole. Plain data, so the voyage's ship layer (three.js) and the fall's
 * canvas (`fall-paint.ts`) draw the same ship. Absolute `M`, `L`, `Q`, `C`, `H` and `Z` only, which is what the ship
 * layer's `parseSvgPath` reads and a canvas's `Path2D` takes as it is.
 */

/** The point of the board that sits on the ship's position: the middle of the body. */
export const SHIP_BOARD_CENTRE = { x: 30, y: 27 } as const;
/** Where the flame hangs from the body, which is also what its scale pivots on. */
export const SHIP_FLAME_ROOT = { x: 30, y: 44 } as const;

/** One SVG path per part, in board units. Exported so the tests can check each against the board. */
export const SHIP_PATHS = {
  flame: 'M24 44Q30 63 36 44Z',
  flame2: 'M27 44Q30 55 33 44Z',
  fins: 'M21.5 31L12 47L22 43ZM38.5 31L48 47L38 43Z',
  body: 'M30 5C38.5 13.5 40 30 37 44H23C20 30 21.5 13.5 30 5Z',
  shade: 'M30 5C38.5 13.5 40 30 37 44H31.5C33.5 30 33.5 14 30 5Z',
  nose: 'M30 5C33.8 8.8 36.2 13.6 37.6 19H22.4C23.8 13.6 26.2 8.8 30 5Z',
} as const;

/** The prototype's `drawShip` colours, and the warm light behind the flame (line 1922). */
export const SHIP_COLOURS = {
  flame: '#FF8A3D',
  flame2: '#FFF0B8',
  fins: '#F26A1B',
  body: '#FAF8F0',
  shade: '#D4CFBF',
  nose: '#FF8A3D',
  band: '#FF8A3D',
  porthole: '#3D8BEA',
  portholeRim: '#1F2A44',
  glow: '#FFAA50',
} as const;

/** The coloured band across the body, and the porthole with its rim, in board units (`drawShip`, lines 873-874). */
export const SHIP_BAND = { x: 22.4, y: 37, width: 15.2, height: 3.2 } as const;
export const SHIP_PORTHOLE = { x: 30, y: 27.5, radius: 4.6, rim: 1.6 } as const;
