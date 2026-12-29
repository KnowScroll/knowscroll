import { box, cuts, line, shape, blob } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { blanket, dropping, pillow, sack } from './bedding.js';
import type { Scene } from './scene.js';

/** What a state needs besides the body: something to sit on, to climb, to lie under, to be busy with. */
export interface Prop {
  readonly behind?: (pen: Pen, scene: Scene) => void;
  readonly onBody?: (pen: Pen, scene: Scene) => void;
  readonly inHand?: (pen: Pen, scene: Scene) => void;
  readonly over?: (pen: Pen, scene: Scene) => void;
}

function stool(pen: Pen, { joints, tones }: Scene): void {
  const [x, hipY] = joints.hip;
  const seat = hipY + 2.4;
  line(
    pen,
    [
      [x - 3.6, seat + 1],
      [x - 5, -0.6],
    ],
    tones.ink,
    1.5,
  );
  line(
    pen,
    [
      [x + 2.6, seat + 1],
      [x + 4, -0.6],
    ],
    tones.ink,
    1.5,
  );
  line(
    pen,
    [
      [x - 4.2, seat * 0.45],
      [x + 3.2, seat * 0.45],
    ],
    tones.ink,
    0.9,
  );
  box(pen, x - 5.4, seat, 10, 2, tones.ink, 0.2);
  cuts(pen, tones.cut, [[x - 4.8, seat + 0.6, 7, 0.3]]);
}

function ladder(pen: Pen, { tones }: Scene): void {
  const rail = (foot: number): void =>
    line(
      pen,
      [
        [foot, -0.4],
        [foot + 5.4, -52],
      ],
      tones.ink,
      1.3,
    );
  rail(1.4);
  rail(10.2);
  for (let rung = 1; rung < 9; rung += 1) {
    const y = -rung * 5.8;
    const x = 1.4 - (y / 52) * 5.4;
    line(
      pen,
      [
        [x, y],
        [x + 8.8, y],
      ],
      tones.ink,
      1,
    );
  }
}

/** A sloped writing desk with a sheet on it, an ink pot and the quill in the hand. */
function desk(pen: Pen, { joints, tones }: Scene): void {
  const x = joints.hip[0] + 7;
  const top = joints.hip[1] - 6.4;
  line(
    pen,
    [
      [x + 1.4, top + 3],
      [x + 0.6, -0.4],
    ],
    tones.ink,
    1.4,
  );
  line(
    pen,
    [
      [x + 11, top + 1],
      [x + 12, -0.4],
    ],
    tones.ink,
    1.4,
  );
  shape(
    pen,
    [
      [x - 1.6, top + 2.6],
      [x + 13.6, top - 0.8],
      [x + 13.6, top + 1.8],
      [x - 1.6, top + 5],
    ],
    tones.ink,
    0.2,
  );
  shape(
    pen,
    [
      [x, top + 1.6],
      [x + 8.4, top - 0.4],
      [x + 8.6, top + 0.5],
      [x + 0.2, top + 2.5],
    ],
    tones.paper,
    0,
  );
  box(pen, x + 10.2, top - 2.8, 2.6, 2.6, tones.ink, 0);
  cuts(pen, tones.cut, [[x - 0.6, top + 3.8, 12.6, 0.3, -0.22]]);
}

function quill(pen: Pen, { joints, tones }: Scene): void {
  const [x, y] = joints.nearArm.hand;
  blob(
    pen,
    [
      [x - 0.4, y],
      [x - 4.6, y - 5.4],
      [x - 6.4, y - 10],
      [x - 2.6, y - 6.6],
    ],
    tones.ink,
  );
  line(
    pen,
    [
      [x + 1.2, y + 2],
      [x - 6, y - 9.4],
    ],
    tones.ink,
    0.4,
  );
  cuts(pen, tones.paper, [[x - 5.4, y - 8.6, 6.4, 0.3, 1.0]]);
}

/** An open book held up to the eyes: two pale pages that dip into the spine, in a black cover. */
function book(pen: Pen, { joints, tones }: Scene): void {
  const x = (joints.nearArm.hand[0] + joints.farArm.hand[0]) / 2 + 0.6;
  const y = (joints.nearArm.hand[1] + joints.farArm.hand[1]) / 2 - 1.6;
  pen.save();
  pen.translate(x, y);
  pen.rotate(-0.5);
  shape(
    pen,
    [
      [-6.4, -4.6],
      [0, -3.4],
      [6.4, -4.8],
      [6.6, 3.6],
      [0, 4.8],
      [-6.6, 3.8],
    ],
    tones.ink,
    0.1,
  );
  for (const side of [-1, 1])
    shape(
      pen,
      [
        [side * 0.3, -2.4],
        [side * 5.6, -3.6],
        [side * 5.7, 2.6],
        [side * 0.3, 3.6],
      ],
      tones.paper,
      0,
    );
  cuts(
    pen,
    tones.ink,
    [-1.6, 0, 1.6].flatMap((row) => [
      [-4.9, row - 0.3, 3.8, 0.24, 0.12] as const,
      [1.1, row + 0.1, 3.8, 0.24, -0.12] as const,
    ]),
  );
  pen.restore();
}

/** A small box under the arm with a sheaf of papers on it: what somebody brings who is not bent under a load. */
function parcel(pen: Pen, { joints, tones }: Scene): void {
  const [x, y] = joints.nearArm.hand;
  const left = x - 7.4;
  const sheets = [
    [left - 0.6, y - 7.6],
    [left + 10.6, y - 10.4],
    [left + 12, y - 5.8],
    [left + 1, y - 3.6],
  ] as const;
  shape(pen, sheets, tones.paper, 0);
  line(pen, [...sheets, sheets[0]], tones.ink, 0.6);
  cuts(pen, tones.ink, [
    [left + 1.6, y - 6.6, 8, 0.22, -0.25],
    [left + 2.2, y - 5, 8, 0.22, -0.25],
  ]);
  box(pen, left, y - 3.8, 11.4, 6.6, tones.ink, 0);
  line(
    pen,
    [
      [left + 0.6, y - 3.2],
      [left + 10.8, y - 3.2],
      [left + 10.8, y + 2.2],
      [left + 0.6, y + 2.2],
      [left + 0.6, y - 3.2],
    ],
    tones.cut,
    0.6,
  );
  cuts(pen, tones.cut, [[left + 1.6, y - 1, 8.4, 0.34]]);
}

export const PROPS: Readonly<Record<string, Prop>> = {
  bringing: { inHand: parcel },
  sitting: { behind: stool },
  writing: { behind: stool, inHand: (pen, scene) => (desk(pen, scene), quill(pen, scene)) },
  reading: { inHand: book },
  carrying: { onBody: sack },
  climbing: { behind: ladder },
  asleep: { behind: pillow, over: blanket },
  falling: { behind: dropping },
};
