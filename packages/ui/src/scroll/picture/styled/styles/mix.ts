import type { PictureStyle } from '../types';
import { defineStyle } from './style';

/**
 * "Ink sketch" (round 5's mix, registered at the end of the prototype's `kit.js`): the defaults themselves. Solid ink on a
 * pale dotted ground with one accent, a hand-drawn line and handwritten words, the serif face for figures.
 */
export const mix: PictureStyle = defineStyle({
  id: 'mix',
  name: 'Ink sketch',
  short: 'Ink sketch',
  accent: 'red',
  blurb: "Round 5's mix: solid ink on a pale dotted ground with one accent, a hand-drawn line and handwritten words.",
  suits: ['any'],
});
