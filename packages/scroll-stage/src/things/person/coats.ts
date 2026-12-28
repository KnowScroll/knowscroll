import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { FINE_COATS } from './coats-fine.js';
import { PLAIN_COATS } from './coats-plain.js';
import type { Coat } from './wardrobe.js';

/** What tells one coat from another above the waist. */
export const COAT_DETAILS: Readonly<Record<Coat, (pen: Pen, tones: Tones) => void>> = {
  ...PLAIN_COATS,
  ...FINE_COATS,
  // Above the waist an old man's coat is a jacket; it is longer below.
  frockcoat: PLAIN_COATS.jacket,
};
