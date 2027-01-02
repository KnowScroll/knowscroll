import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { FINE_COATS } from './coats-fine.js';
import { OLD_COATS } from './old-coats.js';
import { PERIOD_COATS } from './coats-period.js';
import { PLAIN_COATS } from './coats-plain.js';
import type { Coat } from './wardrobe.js';

/** What tells one coat from another above the waist. */
export const COAT_DETAILS: Readonly<Record<Coat, (pen: Pen, tones: Tones) => void>> = {
  ...PLAIN_COATS,
  ...FINE_COATS,
  ...OLD_COATS,
  ...PERIOD_COATS,
  // Above the waist an old man's coat is a jacket; it is longer below.
  frockcoat: PLAIN_COATS.jacket,
};

/** These are cut out in pale with a black edge, body and skirt. */
export const PALE_COATS: ReadonlySet<Coat> = new Set(['labcoat', 'toga', 'surcoat', 'tee']);
