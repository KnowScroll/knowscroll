import type { Limb, Pose } from './skeleton.js';

/** What a pose may move with: seconds that never stop, and how far the person has walked, in stage units. */
export interface Clock {
  readonly time: number;
  readonly travelled: number;
  readonly seed: number;
}

export const STANDING: Pose = {
  torso: 1,
  head: 0,
  nearArm: [3, 10],
  farArm: [-8, 14],
  nearLeg: [5, 4],
  farLeg: [-6, 2],
  rise: 0,
  shift: 0,
};

const pose = (changes: Partial<Pose>): Pose => ({ ...STANDING, ...changes });
const wave = (clock: Clock, speed: number): number => Math.sin(clock.time * speed + clock.seed);

/** One moment of a walk or a run; the far side is half a stride away from the near side. */
function stride(clock: Clock, gait: 'walk' | 'run'): Pose {
  const run = gait === 'run';
  const phase = (clock.travelled / (run ? 40 : 27)) * Math.PI * 2 + clock.seed + 1.1;
  // Legs pass each other quickly and linger at full stride, so that a still moment is nearly always a clear step.
  const at = phase + 0.42 * Math.sin(phase * 2);
  const leg = (at: number): Limb => [
    Math.sin(at) * (run ? 40 : 26) + (run ? 8 : 0),
    Math.max(0, Math.cos(at)) * (run ? 100 : 52) + (run ? 22 : 4),
  ];
  const arm = (at: number): Limb => [-Math.sin(at) * (run ? 52 : 22) - (run ? 6 : 2), run ? 86 : 16];
  return pose({
    torso: run ? 17 : 4,
    head: run ? -8 : 0,
    nearLeg: leg(at),
    farLeg: leg(at + Math.PI),
    nearArm: arm(at),
    farArm: arm(at + Math.PI),
    // Both feet leave the ground twice in a running stride.
    rise: run ? Math.max(0, -Math.cos(at * 2)) * 2.4 : 0,
  });
}

/** Down on one knee, the other foot planted before it. */
const KNEELING = pose({
  torso: 9,
  head: 6,
  nearLeg: [84, 92],
  farLeg: [2, 94],
  nearArm: [30, 55],
  farArm: [16, 62],
});

const SITTING = pose({
  torso: -3,
  head: 3,
  nearLeg: [86, 86],
  farLeg: [72, 80],
  nearArm: [22, 58],
  farArm: [12, 60],
  shift: -3,
});

/** Every state of the catalogue. */
export const POSES: Readonly<Record<string, (clock: Clock) => Pose>> = {
  standing: (clock) =>
    pose({ torso: 1 + wave(clock, 1.5) * 0.7, head: wave(clock, 0.6) * 2, nearArm: [3 + wave(clock, 1.5), 10] }),
  walking: (clock) => stride(clock, 'walk'),
  running: (clock) => stride(clock, 'run'),
  pointing: () => pose({ torso: 4, head: -3, nearArm: [94, 2], farArm: [-20, 34], nearLeg: [12, 3], farLeg: [-10, 0] }),
  waving: (clock) => pose({ torso: -3, head: -6, nearArm: [106, 46 + wave(clock, 7) * 24] }),
  cheering: (clock) => {
    const hop = Math.abs(wave(clock, 5));
    return pose({
      torso: -6,
      head: -16,
      nearArm: [126 + hop * 10, 18],
      farArm: [222 - hop * 10, -10],
      nearLeg: [13, 10 - hop * 8],
      farLeg: [-14, 10 - hop * 8],
      rise: hop * 2.6,
    });
  },
  sitting: (clock) => ({ ...SITTING, head: SITTING.head + wave(clock, 0.8) * 2 }),
  kneeling: () => KNEELING,
  lying: () =>
    pose({
      torso: -90,
      head: 8,
      nearArm: [86, 4],
      farArm: [80, 6],
      nearLeg: [90, 0],
      farLeg: [96, 14],
      shift: 2,
    }),
  asleep: (clock) =>
    pose({
      torso: -85 + wave(clock, 1.3) * 1.2,
      head: 8,
      nearArm: [56, 34],
      farArm: [66, 40],
      nearLeg: [108, 70],
      farLeg: [96, 52],
      shift: 1,
    }),
  hammering: (clock) => {
    // Lifted slowly, brought down fast.
    const swing = Math.max(0, wave(clock, 3.4)) ** 0.6;
    return pose({
      torso: 34 - swing * 18,
      head: 4,
      nearArm: [38 + swing * 66, 34 + swing * 22],
      farArm: [24 + swing * 48, 48 + swing * 18],
      nearLeg: [26, 20],
      farLeg: [-20, 6],
    });
  },
  writing: (clock) => ({
    ...SITTING,
    torso: 14,
    head: 18,
    nearArm: [34 + wave(clock, 9) * 2, 70 + wave(clock, 13) * 4],
    farArm: [30, 64],
    shift: -5,
  }),
  reading: (clock) =>
    pose({ torso: 0, head: 17 + wave(clock, 0.5) * 3, nearArm: [24, 92], farArm: [40, 76], shift: -2 }),
  carrying: () =>
    pose({ torso: 24, head: -12, nearArm: [52, 118], farArm: [34, 128], nearLeg: [20, 22], farLeg: [-18, 8] }),
  // Upright, one foot forward as somebody who has just come in, a box held against him and papers on it.
  bringing: (clock) =>
    pose({
      torso: 3,
      head: wave(clock, 0.7) * 2,
      nearArm: [16, 76],
      farArm: [30, 66],
      nearLeg: [16, 4],
      farLeg: [-14, 8],
    }),
  climbing: (clock) => {
    const reach = wave(clock, 2.2) * 0.5 + 0.5;
    return pose({
      torso: 8,
      head: -18,
      nearArm: [142 - reach * 30, 18 + reach * 40],
      farArm: [110 + reach * 32, 58 - reach * 40],
      nearLeg: [68 - reach * 40, 96 - reach * 56],
      farLeg: [28 + reach * 40, 40 + reach * 56],
      rise: 4,
      shift: -3,
    });
  },
  // The head goes right back and the hands meet behind it, so that nothing hides the lifted nose.
  // Leaning back with the face to the sky, a free hand held over the eyes as a shade.
  'looking-up': (clock) =>
    pose({ torso: -13, head: -54 + wave(clock, 0.6) * 2, nearArm: [112, 104], farArm: [-32, -4], farLeg: [-14, 2] }),
  // A courtly bow: one foot forward, the hat swept low.
  bowing: () => pose({ torso: 50, head: 12, nearArm: [36, 8], farArm: [-54, 8], nearLeg: [20, 0], farLeg: [-8, 8] }),
  falling: (clock) =>
    pose({
      torso: -44,
      head: 14,
      nearArm: [140 + wave(clock, 11) * 12, 22],
      farArm: [236 - wave(clock, 11) * 12, -26],
      nearLeg: [74, 38],
      farLeg: [30, 70],
      rise: 7,
      shift: -3,
    }),
};
