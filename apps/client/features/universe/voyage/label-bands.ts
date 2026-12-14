/**
 * Where names may not sit, as the prototype keeps them (its label pass, `top` and `bot`): clear of the header and of the
 * chips and caption at the bottom. On a desktop (the prototype's `W >= 900`) the bands are narrower. In a file of its own
 * with nothing imported, so the field of friends reads the same bands, and the empty sky the same width, as the stage
 * (`stage-room.ts` passes them on) without a loop of imports.
 */
export const LABEL_BANDS = {
  phone: { top: 150, bottom: 196 },
  desktop: { top: 64, bottom: 46 },
} as const;
/**
 * From this stage width (px) the stage, the field of friends, the group names, the empty sky and the lines under the header
 * (the flight line, the birth line) take their desktop numbers (the prototype's `W >= 900`). It is the width of the stage and
 * not the surface's desktop breakpoint (1024), so a stage of 900 to 1023 points has the desktop's bands under the tablet layout.
 */
export const DESKTOP_WIDTH = 900;

/** How far down the flight line (and the birth line, which stands where it does) sits: the prototype's 226 points on a phone, a fifth of the height from {@link DESKTOP_WIDTH}. */
export const FLIGHT_LINE_TOP = { phone: 226, desktopShare: 0.2 } as const;
