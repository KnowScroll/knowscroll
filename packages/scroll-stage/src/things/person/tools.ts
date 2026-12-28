import { blob, box, cuts, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Scene } from './props.js';
import type { Work } from './wardrobe.js';

/** A tool goes on from the near hand to where the work is, so that it follows the arm through its swing. */
const TOOLS: Readonly<Record<Work, (pen: Pen, scene: Scene) => void>> = {
  hammer: (pen, { joints, tones }) => {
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
  },
  broom: (pen, { joints, tones, time }) => {
    const [x, y] = joints.nearArm.hand;
    const end: Spot = [x + 9 + Math.sin(time * 3.4) * 1.6, -5];
    line(pen, [[x - 3.4, y - 6], end], tones.ink, 1.1);
    shape(
      pen,
      [
        [end[0] - 1.8, end[1] - 1],
        [end[0] + 1.2, end[1] - 1.8],
        [end[0] + 7, -0.2],
        [end[0] + 3, -0.8],
        [end[0] + 1.6, 0.2],
        [end[0] - 1, -0.6],
        [end[0] - 3.4, 0],
      ],
      tones.ink,
      0.3,
    );
    cuts(pen, tones.cut, [
      [end[0] - 0.6, end[1], 4.4, 0.3, 1.25],
      [end[0] + 0.8, end[1] - 0.4, 5, 0.3, 0.85],
    ]);
  },
  scythe: (pen, { joints, tones }) => {
    const [x, y] = joints.nearArm.hand;
    const heel: Spot = [x + 9, -8];
    // The snath, bent, with a second grip for the other hand.
    line(pen, [[x - 6, y - 8], [x, y], [x + 6.4, y + 8], heel], tones.ink, 1.4);
    line(
      pen,
      [
        [x - 2.6, y - 3.6],
        [x + 0.8, y - 5.4],
      ],
      tones.ink,
      1.2,
    );
    // The blade is held clear of the black ground: a long hook, broad at the heel, its point turned up.
    pen.beginPath();
    pen.moveTo(heel[0] + 1, heel[1] - 2);
    pen.quadraticCurveTo(heel[0] - 9, heel[1] - 1, heel[0] - 22, heel[1] - 4);
    pen.quadraticCurveTo(heel[0] - 12, heel[1] + 6.4, heel[0] + 1, heel[1] + 2);
    pen.closePath();
    pen.fill(tones.ink);
    pen.beginPath();
    pen.moveTo(heel[0] - 0.4, heel[1] + 1);
    pen.quadraticCurveTo(heel[0] - 12, heel[1] + 4.6, heel[0] - 20.4, heel[1] - 2.6);
    pen.stroke(tones.paper, 0.7);
    cuts(pen, tones.cut, [
      [heel[0] - 17, heel[1] + 7, 3.6, 0.3, -1.3],
      [heel[0] - 13, heel[1] + 8, 4.4, 0.3, -1.9],
    ]);
  },
  stir: (pen, { joints, tones, time }) => {
    const [x, y] = joints.nearArm.hand;
    const bowl: Spot = [15 + Math.sin(time * 4) * 2, -13];
    line(pen, [[x, y], bowl], tones.ink, 1);
    line(
      pen,
      [
        [11, -4],
        [9.6, -0.2],
      ],
      tones.ink,
      1.2,
    );
    line(
      pen,
      [
        [19, -4],
        [20.4, -0.2],
      ],
      tones.ink,
      1.2,
    );
    blob(
      pen,
      [
        [8.4, -13],
        [15, -13.8],
        [21.6, -13],
        [20.8, -6],
        [15, -3.2],
        [9.2, -6],
      ],
      tones.ink,
    );
    box(pen, 7.6, -14.4, 14.8, 2, tones.ink, 0);
    cuts(pen, tones.cut, [
      [8.6, -13.6, 12.6, 0.35],
      [10, -11, 6, 0.5, 1.7],
      [10.6, -6, 6.4, 0.4, 0.4],
    ]);
  },
  spade: (pen, { joints, tones }) => {
    const [x, y] = joints.nearArm.hand;
    const neck: Spot = [x + 7.4, -6];
    line(pen, [[x - 3, y - 4.4], neck], tones.ink, 1.2);
    line(
      pen,
      [
        [x - 4.6, y - 3.6],
        [x - 1.6, y - 5.8],
      ],
      tones.ink,
      1.1,
    );
    shape(
      pen,
      [
        [neck[0] - 2.4, neck[1] + 0.6],
        [neck[0] + 1.6, neck[1] - 1.8],
        [neck[0] + 4.6, neck[1] + 4],
        [neck[0] + 1, neck[1] + 6],
      ],
      tones.ink,
      0,
    );
    blob(
      pen,
      [
        [neck[0] - 1, -0.2],
        [neck[0] + 3, -3],
        [neck[0] + 8, -2.4],
        [neck[0] + 11, -0.2],
      ],
      tones.ink,
    );
    cuts(pen, tones.cut, [[neck[0] + 3.4, -1.8, 4.4, 0.3, 0.1]]);
  },
  experiment: (pen, { joints, tones, time }) => {
    const [x, y] = joints.nearArm.hand;
    // A flask tipped over a bench where a second one waits.
    box(pen, 9, -14, 14, 2, tones.ink, 0.1);
    line(
      pen,
      [
        [10.6, -12],
        [10.6, -0.2],
      ],
      tones.ink,
      1.3,
    );
    line(
      pen,
      [
        [21.4, -12],
        [21.4, -0.2],
      ],
      tones.ink,
      1.3,
    );
    pen.beginPath();
    pen.arc(15, -17.4, 3.4, 0, Math.PI * 2);
    pen.fill(tones.ink);
    box(pen, 14, -23.4, 2, 3.4, tones.ink, 0);
    cuts(pen, tones.paper, [[12.6, -17, 4.8, 0.8]]);
    shape(
      pen,
      [
        [x - 1, y - 1.4],
        [x + 1.4, y - 2.6],
        [x + 5.2, y + 2.6],
        [x + 3.2, y + 4.2],
      ],
      tones.ink,
      0,
    );
    cuts(pen, tones.paper, [[x + 0.6, y - 0.8, 4, 0.5, 0.95]]);
    const drop = (time * 2.4) % 1;
    cuts(pen, tones.ink, [[x + 4.8, y + 4 + drop * 4, 1.8, 0.6, Math.PI / 2]]);
  },
};

export function drawTool(pen: Pen, work: Work, scene: Scene): void {
  TOOLS[work](pen, scene);
}
