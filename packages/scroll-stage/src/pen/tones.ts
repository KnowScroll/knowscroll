/** The colours of the linocut. Everything on the stage is one of these. */
export const INK = '#14120D';
export const PAPER = '#F2E8D0';
export const CREAM = '#EBD8AC';
/** Greys of the day, from light to dark: far things are lighter. */
export const WARM = ['#CFC2A4', '#A2977F', '#6B655A', '#38352E'] as const;
/** Greys of the night, from dark to light: far things are lighter. */
export const COLD = ['#161D28', '#212B39', '#33404F', '#55636F'] as const;
export const YELLOW = '#FFD83A';
export const YELLOW_LIGHT = '#FFF0A0';
export const GOLD = '#C99A17';
export const WATER = '#71868C';
export const FLESH = '#C98F78';
export const RUST = '#B4604C';
export const YELLOW_RGB = [255, 216, 58] as const;
export const EMBER_RGB = [255, 176, 46] as const;

/** The colours one thing is drawn with. They change when it stands before something dark, so that it never melts into it. */
export interface Tones {
  /** The black of the block. */
  readonly ink: string;
  /** The thin cuts in the black. */
  readonly cut: string;
  /** Second, quieter cuts and shadows. */
  readonly mid: string;
  /** What is cut away: paper, sails, faces of clocks. */
  readonly paper: string;
}
export const DARK_TONES: Tones = { ink: INK, cut: WARM[0], mid: WARM[2], paper: PAPER };
/** A figure cut out in pale before black houses. */
export const PALE_TONES: Tones = { ink: '#B9AD90', cut: INK, mid: WARM[2], paper: PAPER };
