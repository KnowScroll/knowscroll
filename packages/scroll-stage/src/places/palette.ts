import type { Light } from '@knowscroll/scroll-model/stage';
import { INK, PAPER, WARM } from '../pen/tones.js';

/** One sky: washes from the top to the ground. Each begins `from` units above the ground. */
export type Bands = readonly (readonly [from: number, colour: string])[];

/** The colours of a place in one light. Far things are nearer to the sky, near things nearer to the ink. */
export interface Palette {
  readonly sky: Bands;
  /** What hangs in it: a low sun, or a moon among stars. */
  readonly disc: 'sun' | 'moon' | null;
  /** Hills, roofs and shelves: far, middle and near, each with the colour of its cuts. */
  readonly far: string;
  readonly farCut: string;
  readonly middle: string;
  readonly middleCut: string;
  readonly near: string;
  readonly nearCut: string;
  /** Indoor walls, water, and the gouges in the dark ground. */
  readonly wall: string;
  readonly wallCut: string;
  readonly water: string;
  readonly waterCut: string;
  readonly groundCut: string;
  readonly cloud: string;
  /** A big number in this sky. */
  readonly number: string;
}

export const PALETTES: Readonly<Record<Light, Palette>> = {
  dawn: {
    sky: [
      [9999, '#7F8F98'],
      [270, '#A7A89B'],
      [200, '#CDBF9C'],
      [130, '#E6D3A6'],
      [66, '#F6E9C6'],
    ],
    disc: 'sun',
    far: '#A5A28C',
    farCut: '#C9C2A4',
    middle: '#77766A',
    middleCut: '#A39F89',
    near: '#38352E',
    nearCut: '#6B655A',
    wall: '#D9CDAE',
    wallCut: '#BFB190',
    water: '#8C9C9C',
    waterCut: '#5F7277',
    groundCut: '#5C5442',
    cloud: '#C6BFA8',
    number: '#7C6E4B',
  },
  day: {
    sky: [
      [9999, '#DCCDA8'],
      [250, '#E6D9B8'],
      [170, '#F0E5CB'],
      [90, '#F7EEDA'],
    ],
    disc: null,
    far: WARM[0],
    farCut: PAPER,
    middle: WARM[1],
    middleCut: WARM[0],
    near: WARM[3],
    nearCut: WARM[2],
    wall: '#E4D7B7',
    wallCut: '#CDBE9A',
    water: '#71868C',
    waterCut: '#4C6067',
    groundCut: '#5C5442',
    cloud: '#EFE5CC',
    number: '#A08A56',
  },
  dusk: {
    sky: [
      [9999, '#1E2735'],
      [262, '#2E3A4A'],
      [196, '#4B5863'],
      [146, '#80867F'],
      [104, '#BCB08F'],
      [62, '#EBD8AC'],
    ],
    disc: 'sun',
    far: '#7E8579',
    farCut: '#A3A48F',
    middle: '#494B45',
    middleCut: '#6F6E60',
    near: '#24231D',
    nearCut: '#56513F',
    wall: '#6A6454',
    wallCut: '#857D67',
    water: '#5B6C72',
    waterCut: '#33424A',
    groundCut: '#5C5442',
    cloud: '#5F6C73',
    number: '#D9CBA6',
  },
  night: {
    sky: [
      [9999, '#10161F'],
      [250, '#17202C'],
      [160, '#212D3B'],
      [80, '#304050'],
    ],
    disc: 'moon',
    far: '#1A2430',
    farCut: '#2B3947',
    middle: '#111922',
    middleCut: '#24303D',
    near: '#0B0F14',
    nearCut: '#2B3947',
    wall: '#28303A',
    wallCut: '#3A4552',
    water: '#1D2935',
    waterCut: '#3A4B5A',
    groundCut: '#3A3F45',
    cloud: '#26323F',
    number: '#B9C2C4',
  },
};

/** The sky under smoke, whatever the hour. */
export const SMOKE_SKY: Bands = [
  [9999, '#25221C'],
  [270, '#37332A'],
  [190, '#544D40'],
  [120, '#776D59'],
  [62, '#988B70'],
];
export const GROUND = INK;
