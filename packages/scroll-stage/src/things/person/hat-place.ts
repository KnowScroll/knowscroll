import { mix } from '../../pen/numbers.js';
import type { HatPlace } from './head.js';
import type { Joints } from './skeleton.js';
import type { Hat, Wardrobe } from './wardrobe.js';

/** These are tied, strapped or too proud to come off. */
const FAST: ReadonlySet<Hat> = new Set([
  'none',
  'crest',
  'crown',
  'diadem',
  'scarf',
  'bonnet',
  'souwester',
  'kettle',
  'galea',
  'helm',
  'veil',
  'hood',
  'headcloth',
  'mobcap',
  'steel',
  'combat',
]);

interface Rest {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
}

/** Where a hat that was taken off goes in each state: waved in the hand, swept in a bow, laid by the head, knocked away. */
const RESTS: Readonly<Record<string, (joints: Joints) => Rest>> = {
  cheering: ({ nearArm: { hand } }) => ({ x: hand[0] + 0.6, y: hand[1] + 1.2, turn: 0.5 }),
  bowing: ({ nearArm: { hand } }) => ({ x: hand[0] + 2.6, y: hand[1] + 0.6, turn: 1.9 }),
  lying: ({ head }) => ({ x: head[0] - 8, y: 0.8, turn: 0 }),
  asleep: ({ head }) => ({ x: head[0] - 9, y: 0.8, turn: -0.25 }),
  falling: ({ head }) => ({ x: head[0] - 6, y: head[1] - 9, turn: -1.5 }),
};

export function hatPlace(joints: Joints, wardrobe: Wardrobe, is: (state: string) => number): HatPlace {
  let [x, y] = joints.head;
  let turn = joints.face;
  let gone = 0;
  if (!FAST.has(wardrobe.hat))
    for (const [state, rest] of Object.entries(RESTS)) {
      const share = is(state);
      if (share <= 0) continue;
      const to = rest(joints);
      x = mix(x, to.x, share);
      y = mix(y, to.y, share);
      turn = mix(turn, to.turn, share);
      gone += share;
    }
  // A face turned to the sky pushes the hat to the back of the head; turned as far as the face, its brim would cross it.
  turn *= 1 - 0.6 * is('looking-up');
  return { at: [x, y], turn, off: gone > 0.5 };
}
