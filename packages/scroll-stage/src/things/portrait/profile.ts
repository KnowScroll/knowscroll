import type { Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Wardrobe } from '../person/index.js';

/** The four kinds of profile. They differ in the nose, the lips and the chin, never in a likeness. */
export type Age = 'man' | 'woman' | 'child' | 'old';

const WOMEN: ReadonlySet<string> = new Set(['dress', 'bustle', 'crinoline', 'gown', 'jumper', 'bodice', 'kirtle']);

export function ageOf({ height, stoop, coat }: Wardrobe): Age {
  if (height < 0.8) return 'child';
  if (WOMEN.has(coat)) return 'woman';
  return stoop > 0 ? 'old' : 'man';
}

export interface Features {
  readonly nose: Spot;
  readonly bridge: Spot;
  readonly upperLip: Spot;
  readonly lowerLip: Spot;
  readonly chin: Spot;
  readonly brow: Spot;
  /** Where the front of the neck meets the chest. */
  readonly throat: number;
}

export const FEATURES: Readonly<Record<Age, Features>> = {
  man: {
    nose: [26, -50],
    bridge: [16.8, -62.5],
    upperLip: [20.6, -43.4],
    lowerLip: [19.6, -39.2],
    chin: [19.4, -32.4],
    brow: [18.8, -66.8],
    throat: 6,
  },
  woman: {
    nose: [23.6, -50.6],
    bridge: [16.2, -62],
    upperLip: [21.4, -43.6],
    lowerLip: [20.8, -39],
    chin: [17.4, -33],
    brow: [17.4, -66.5],
    throat: 3,
  },
  child: {
    nose: [20.4, -52],
    bridge: [16.4, -59],
    upperLip: [18, -45.4],
    lowerLip: [17, -42],
    chin: [14.6, -37],
    brow: [20.4, -69],
    throat: 2,
  },
  old: {
    nose: [26.8, -48],
    bridge: [17.4, -62.5],
    upperLip: [18.6, -43],
    lowerLip: [18, -39.6],
    chin: [21, -32],
    brow: [19, -66],
    throat: 5,
  },
};

/** The jaw swings about a point by the ear: `drop` is how far, in radians. */
export function jawed([x, y]: Spot, drop: number): Spot {
  const hingeX = -4;
  const hingeY = -50;
  const cos = Math.cos(drop);
  const sin = Math.sin(drop);
  return [hingeX + (x - hingeX) * cos - (y - hingeY) * sin, hingeY + (x - hingeX) * sin + (y - hingeY) * cos];
}

/** The outline of head and neck, from the nape over the crown and down the face. `open` is how wide the mouth is, 0 to 1. */
export function outlineOf(features: Features, open: number): readonly Spot[] {
  const { nose, bridge, upperLip, lowerLip, chin, brow, throat } = features;
  const drop = open * 0.4;
  const corner: Spot = [mix(upperLip[0] - 3.2, 5, open), mix(upperLip[1] + 1.8, -40, open)];
  return [
    [-15.4, -18],
    [-14.4, -40],
    [-19, -48],
    [-22, -62],
    [-17, -77],
    [-3, -85],
    [11, -81],
    [17, -73],
    brow,
    bridge,
    [(bridge[0] + nose[0]) / 2 - 0.4, (bridge[1] + nose[1]) / 2],
    nose,
    [nose[0] - 2.4, nose[1] + 3],
    [upperLip[0] - 2.2, upperLip[1] - 3.2],
    upperLip,
    corner,
    jawed(lowerLip, drop),
    jawed([lowerLip[0] - 2.4, lowerLip[1] + 2.8], drop),
    jawed(chin, drop),
    jawed([chin[0] - 4, chin[1] + 3.8], drop),
    jawed([6, -28.6], drop),
    [throat + 0.6, -22],
    [throat + 2, -13],
  ];
}
