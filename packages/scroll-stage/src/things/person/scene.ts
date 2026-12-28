import type { Tones } from '../../pen/tones.js';
import type { Joints } from './skeleton.js';

/** What a thing in somebody's hands or on their back is drawn from. */
export interface Scene {
  readonly joints: Joints;
  readonly tones: Tones;
  readonly time: number;
}
