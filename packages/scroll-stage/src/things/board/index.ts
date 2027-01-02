import { dot, line } from '../../pen/marks.js';
import { ease } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { faded } from '../kit.js';
import type { DrawThing } from '../look.js';
import { drawFigure } from '../person/figure.js';
import { blend, solve } from '../person/skeleton.js';
import type { Wardrobe } from '../person/wardrobe.js';
import { chairBacks, papers, table } from './bench.js';
import { BOARD_STATES, BOARDS, CHAIR, poseAt, type BoardState } from './members.js';

const PLACES = [-55, -29, -1, 28, 54] as const;
/** They look in towards the chair. */
const FACING = [1, 1, 1, -1, -1] as const;
/** The hips, on a seat that is not seen. */
const SEAT = -14.5;
/** A little larger than people who stand beside them, or five heads would be lost behind one table. */
const LARGER = 1.12;

type Weights = Readonly<Record<BoardState, number>>;

/** Turning round is seen as a narrowing and a widening again, never as a jump. */
function turnOf(seat: number, refusing: number): number {
  const facing = FACING[seat] ?? 1;
  if (seat === CHAIR) return facing;
  const away = ease(0.2, 0.8, refusing);
  return (away < 0.5 ? facing : -facing) * Math.max(0.35, Math.abs(1 - 2 * away));
}

function quill(pen: Pen, [x, y]: readonly [number, number], feather: boolean, { ink, paper }: Tones): void {
  line(
    pen,
    [
      [x + 1.6, y + 1.8],
      [x - 3.4, y - 6.4],
    ],
    ink,
    0.8,
  );
  if (feather)
    line(
      pen,
      [
        [x - 1.4, y - 3],
        [x - 4.6, y - 9.4],
      ],
      paper,
      1.7,
    );
}

/**
 * Two forearms crossed high on the chest, pale with a dark edge. They are drawn bold, as one cross on each of them: arms folded as
 * they really are cannot be told from writing across a room.
 */
function crossedArms(pen: Pen, { ink, paper }: Tones): void {
  for (const [from, to] of [
    [
      [-3.4, -3.4],
      [6.6, -11],
    ],
    [
      [6.6, -3.4],
      [-3.4, -11],
    ],
  ] as const) {
    line(pen, [from, to], ink, 3.9);
    dot(pen, to[0], to[1], 2.4, ink);
    line(pen, [from, to], paper, 2.2);
    dot(pen, to[0], to[1], 1.55, paper);
  }
}

function member(pen: Pen, wardrobe: Wardrobe, seat: number, weights: Weights, look: string, tones: Tones): void {
  const pose = blend(BOARD_STATES.map((state) => [poseAt(state, seat), weights[state]]));
  // The hips are held: a board does not stand up.
  const size = wardrobe.height * LARGER;
  const joints = solve(pose, [0, SEAT / size]);
  pen.save();
  pen.translate(PLACES[seat] ?? 0, 0);
  pen.scale(turnOf(seat, weights.refusing) * size, size);
  drawFigure(
    pen,
    {
      joints,
      wardrobe,
      tones,
      wind: 0,
      time: 0,
      hat: { at: joints.head, turn: joints.face, off: false },
      point: 0,
      spread: seat === CHAIR ? weights.refusing : weights.agreeing,
    },
    {},
  );
  pen.save();
  pen.translate(joints.hip[0], joints.hip[1]);
  pen.rotate(joints.spine);
  if (look === 'suits' && wardrobe.coat === 'tails') tie(pen, tones);
  if (seat !== CHAIR) faded(pen, weights.refusing, () => crossedArms(pen, tones));
  pen.restore();
  faded(pen, weights.writing, () => quill(pen, joints.nearArm.hand, look === 'wigs', tones));
  pen.restore();
}

/** The knot and blade of a tie down the white of a shirt: a suit, where a beard would say another century. */
function tie(pen: Pen, { ink }: Tones): void {
  line(
    pen,
    [
      [2.3, -11.6],
      [3.1, -6.6],
    ],
    ink,
    1,
  );
}

/** Five who sit behind one long table with their papers, and judge. */
export const board: DrawThing = (pen, look) => {
  const wardrobes = BOARDS[look.look] ?? BOARDS.beards!;
  // In tenths, so that a few drawings serve the whole way from one state to the next.
  const tenth = (state: BoardState): number => Math.round(look.is(state) * 10) / 10;
  const weights: Weights = {
    listening: tenth('listening'),
    writing: tenth('writing'),
    refusing: tenth('refusing'),
    agreeing: tenth('agreeing'),
  };
  const key = `board ${look.look} ${Object.values(weights).join(' ')} ${look.tones.ink}`;
  pen.sprite(key, { left: -82, top: -62, width: 164, height: 64 }, look.detail, (sheet) => {
    chairBacks(sheet, PLACES, CHAIR, look.tones);
    wardrobes.forEach((wardrobe, seat) => member(sheet, wardrobe, seat, weights, look.look, look.tones));
    table(sheet, look.tones);
    PLACES.forEach((x, seat) => papers(sheet, x, FACING[seat] ?? 1, look.look !== 'suits', look.tones));
  });
};
