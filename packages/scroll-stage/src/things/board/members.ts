import { STANDING } from '../person/poses.js';
import type { Pose } from '../person/skeleton.js';
import { wears, type Wardrobe } from '../person/wardrobe.js';

/** Who sits at the board in each time, from the left. The third has the chair. */
export const BOARDS: Readonly<Record<string, readonly Wardrobe[]>> = {
  wigs: [
    wears({ coat: 'skirted', hat: 'tricorn', hair: 'queue' }),
    wears({ coat: 'skirted', hair: 'wig' }),
    wears({ coat: 'royal', hair: 'wig', height: 1.06 }),
    wears({ coat: 'skirted', hair: 'wig', extras: ['glasses'] }),
    wears({ coat: 'skirted', hat: 'tricorn', hair: 'queue' }),
  ],
  beards: [
    wears({ coat: 'tails', beard: 'full' }),
    wears({ coat: 'tails', hair: 'bald', beard: 'dark', extras: ['glasses'] }),
    wears({ coat: 'tails', hair: 'silver', beard: 'white', height: 1.04 }),
    wears({ coat: 'tails', beard: 'dark' }),
    wears({ coat: 'tails', hair: 'silver', beard: 'white' }),
  ],
  suits: [
    wears({ coat: 'tails', extras: ['glasses'] }),
    // The women: long hair to the shoulders, or hair in a knot.
    wears({ coat: 'jumper', hair: 'long', height: 0.96, extras: ['earring'] }),
    wears({ coat: 'tails', hair: 'bald', height: 1.04 }),
    wears({ coat: 'tails' }),
    wears({ coat: 'jumper', hair: 'bun', height: 0.97, extras: ['glasses'] }),
  ],
};

export const CHAIR = 2;

/** Their knees are bent under the table, which stands before them. */
const sits = (changes: Partial<Pose>): Pose => ({ ...STANDING, nearLeg: [86, 86], farLeg: [80, 82], ...changes });

export const BOARD_STATES = ['listening', 'writing', 'refusing', 'agreeing'] as const;
export type BoardState = (typeof BOARD_STATES)[number];

const MEMBER: Readonly<Record<BoardState, Pose>> = {
  listening: sits({ torso: 1, head: 0, nearArm: [20, 74], farArm: [12, 84] }),
  writing: sits({ torso: 17, head: 26, nearArm: [40, 62], farArm: [24, 66] }),
  // Arms crossed high on the chest, the chin up.
  refusing: sits({ torso: -5, head: -16, nearArm: [6, 120], farArm: [30, 100] }),
  // A show of hands.
  agreeing: sits({ torso: 0, head: -8, nearArm: [146, 26], farArm: [12, 84] }),
};

/** The chair does not cross its arms: it holds up the flat of a hand. */
const CHAIRMAN: Readonly<Record<BoardState, Pose>> = {
  ...MEMBER,
  listening: sits({ torso: -2, nearArm: [26, 66], farArm: [20, 70] }),
  refusing: sits({ torso: -4, head: -8, nearArm: [62, 84], farArm: [12, 84] }),
};

export const poseAt = (state: BoardState, seat: number): Pose => (seat === CHAIR ? CHAIRMAN[state] : MEMBER[state]);
