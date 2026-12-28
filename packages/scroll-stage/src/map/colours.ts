import type { Light } from '@knowscroll/scroll-model/stage';
import { INK, PAPER, WATER, YELLOW } from '../pen/tones.js';

/** The colours of the land seen from above, in one light. */
export interface MapColours {
  readonly sky: string;
  readonly land: string;
  /** Pale and dark cuts across the land. */
  readonly ridge: string;
  readonly furrow: string;
  readonly river: string;
  readonly bank: string;
  readonly sea: string;
  readonly wave: string;
  readonly wood: string;
  readonly roof: string;
  readonly house: string;
  readonly smoke: string;
  /** Names, rings and roads, and what surrounds the letters. */
  readonly words: string;
  readonly around: string;
  readonly number: string;
}

const NIGHT: MapColours = {
  sky: '#1C2531',
  land: '#2F3C49',
  ridge: '#425261',
  furrow: '#273340',
  river: WATER,
  bank: '#161D27',
  sea: '#212B39',
  wave: '#3D4C5B',
  wood: '#161D27',
  roof: INK,
  house: '#8A8069',
  smoke: '#B3AF9F',
  words: PAPER,
  around: '#1C2531',
  number: '#B9C2C4',
};
const DAY: MapColours = {
  sky: '#E6D9B8',
  land: '#D6C79E',
  ridge: '#E7DBB8',
  furrow: '#C0AF84',
  river: '#8FA3A8',
  bank: '#A5946A',
  sea: '#A9B7B5',
  wave: '#C6CFC8',
  wood: '#8D8262',
  roof: INK,
  house: '#F2E8D0',
  smoke: '#7D776A',
  words: INK,
  around: '#E9DEBF',
  number: '#7C6E4B',
};
export const MAP_COLOURS: Readonly<Record<Light, MapColours>> = {
  night: NIGHT,
  dusk: {
    ...NIGHT,
    sky: '#3A3F45',
    land: '#4A4C4A',
    ridge: '#646358',
    furrow: '#3C3E3E',
    sea: '#33404F',
    wave: '#55636F',
    around: '#33363A',
  },
  day: DAY,
  dawn: { ...DAY, land: '#CDBB93', ridge: '#E9DDB9', furrow: '#B5A47C', sea: '#9DAEB0' },
};
export const MAP_LIGHT = YELLOW;
