import { box, cuts, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Scene } from './props.js';

/** The hammer goes on from the near hand, so that it follows the arm through its swing down to the anvil. */
export function drawHammering(pen: Pen, { joints, tones }: Scene): void {
  const [x, y] = joints.nearArm.hand;
  const angle = joints.nearArm.reach + 0.9;
  const head: Spot = [x + Math.sin(angle) * 8.4, y + Math.cos(angle) * 8.4];
  line(pen, [[x - Math.sin(angle) * 1.6, y - Math.cos(angle) * 1.6], head], tones.ink, 1.25);
  pen.save();
  pen.translate(...head);
  pen.rotate(-angle);
  box(pen, -3.4, -1.6, 6.8, 3.4, tones.ink, 0);
  cuts(pen, tones.cut, [[-2.8, -0.7, 5.2, 0.3]]);
  pen.restore();
  shape(
    pen,
    [
      [9, -10.4],
      [19, -10.4],
      [23, -8.8],
      [17.4, -7.2],
      [16.4, -3],
      [18.4, -0.2],
      [10, -0.2],
      [12, -3],
      [11.4, -7],
    ],
    tones.ink,
    0.2,
  );
  cuts(pen, tones.cut, [
    [10, -9.4, 10, 0.4],
    [13.4, -6.4, 4, 0.3, 1.4],
  ]);
}
