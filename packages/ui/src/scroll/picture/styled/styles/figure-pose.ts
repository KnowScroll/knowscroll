import type { Point, Pose } from '../types';

/** A limb as its three points: where it starts, where it bends, where it ends. */
export type Tri = readonly [Point, Point, Point];

/**
 * Where the limbs of the drawn person are in each pose, as shares of the person's height: across from the middle, and up
 * from the feet. `front` is the arm that does the pose (it points, waves or goes to the chin), `back` the other one.
 */
export function limbsOf(pose: Pose): { readonly legs: readonly Tri[]; readonly back: Tri; readonly front: Tri } {
  const legs: readonly Tri[] =
    pose === 'walk'
      ? [
          [
            [-0.03, 0.46],
            [-0.1, 0.24],
            [-0.19, 0.02],
          ],
          [
            [0.03, 0.46],
            [0.09, 0.24],
            [0.2, 0.02],
          ],
        ]
      : [
          [
            [-0.04, 0.46],
            [-0.06, 0.24],
            [-0.07, 0.02],
          ],
          [
            [0.04, 0.46],
            [0.06, 0.24],
            [0.07, 0.02],
          ],
        ];
  const back: Tri =
    pose === 'walk'
      ? [
          [-0.11, 0.7],
          [-0.2, 0.58],
          [-0.24, 0.47],
        ]
      : [
          [-0.11, 0.7],
          [-0.15, 0.58],
          [-0.14, 0.45],
        ];
  const front: Tri =
    pose === 'point'
      ? [
          [0.11, 0.7],
          [0.25, 0.73],
          [0.4, 0.76],
        ]
      : pose === 'wave'
        ? [
            [0.11, 0.7],
            [0.2, 0.85],
            [0.22, 0.99],
          ]
        : pose === 'think'
          ? [
              [0.11, 0.69],
              [0.17, 0.58],
              [0.06, 0.8],
            ]
          : pose === 'walk'
            ? [
                [0.11, 0.7],
                [0.19, 0.6],
                [0.25, 0.51],
              ]
            : [
                [0.11, 0.7],
                [0.15, 0.58],
                [0.14, 0.45],
              ];
  return { legs, back, front };
}
