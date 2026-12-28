import { dot, ring, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { sweep, sweeps } from '../carve.js';
import { jawed, type Age, type Features } from './profile.js';

export interface Mood {
  /** 1 the eye is wide, 0 it is shut. */
  readonly eye: number;
  /** How far the mouth is open. */
  readonly shout: number;
}

/** The eye in profile: a pale wedge with the dark of the eye at its front, or a shut lid with lashes. */
function drawEye(pen: Pen, { eye }: Mood, age: Age, { ink, cut, paper }: Tones): void {
  const lift = 2.7 * eye;
  pen.save();
  // A child's eye is large in its face.
  if (age === 'child') {
    pen.translate(11.8, -61.6);
    pen.scale(1.35, 1.45);
    pen.translate(-11.8, 61.6);
  }
  if (eye > 0.12) {
    pen.beginPath();
    pen.moveTo(8, -61.6);
    pen.quadraticCurveTo(11.8, -61.6 - lift * 1.5, 15.8, -62.2);
    pen.quadraticCurveTo(12.6, -60.6 + eye * 1.4, 8, -61.6);
    pen.fill(paper);
    pen.beginPath();
    pen.ellipse(13.6, -61.8, 1.5, Math.min(1.7, lift * 0.62), 0, 0, Math.PI * 2);
    pen.fill(ink);
    dot(pen, 14.2, -62.3, 0.4, paper);
  }
  // The upper lid, which comes down over the eye as it shuts.
  sweep(pen, [7, -61.8], [11.8, mix(-58.6, -65.8, eye)], [16.4, -62.6], mix(1.05, 0.9, eye), eye > 0.12 ? cut : paper);
  if (age === 'woman' || eye <= 0.12)
    sweeps(pen, cut, [
      [[15, -61.8], [16.6, -61], [18, -61.2], 0.5],
      [[13.4, -60.4], [14.4, -58.8], [15.6, -58.2], 0.45],
    ]);
  sweep(pen, [8.6, -58.6], [12, -57.8], [15, -59.2], 0.45, cut);
  pen.restore();
}

function drawBrow(pen: Pen, features: Features, { shout }: Mood, { cut }: Tones): void {
  // A shout pulls the brow down over the eye.
  sweep(
    pen,
    [6.6, -66.6 - shout * 1.6],
    [12, -69 + shout * 1.6],
    [features.brow[0] - 1.6, -66.2 + shout * 2.6],
    1.3,
    cut,
  );
}

/** Nostril, lips and the fold beside them. */
function drawNoseAndMouth(pen: Pen, { nose, bridge, upperLip, lowerLip }: Features, mood: Mood, tones: Tones): void {
  const { cut, paper } = tones;
  const drop = mood.shout * 0.4;
  sweeps(pen, cut, [
    [[bridge[0] - 0.4, -61], [nose[0] - 6.2, nose[1] - 6], [nose[0] - 3.4, nose[1] - 1.6], 0.75],
    [[nose[0] - 7.6, nose[1] - 0.6], [nose[0] - 6.4, nose[1] + 2], [nose[0] - 2.8, nose[1] + 1.4], 0.75],
    [[nose[0] - 8.2, nose[1] + 1.6], [upperLip[0] - 7.4, upperLip[1] - 1], [upperLip[0] - 7, upperLip[1] + 3], 0.55],
    [
      [upperLip[0] - 5.6, upperLip[1] - 0.6],
      [upperLip[0] - 2.6, upperLip[1] - 1],
      [upperLip[0] - 0.5, upperLip[1]],
      0.7,
    ],
  ]);
  sweep(
    pen,
    jawed([lowerLip[0] - 6, lowerLip[1] - 0.2], drop),
    jawed([lowerLip[0] - 3, lowerLip[1] + 0.8], drop),
    jawed([lowerLip[0] - 0.6, lowerLip[1]], drop),
    0.6,
    cut,
  );
  if (mood.shout > 0.35) {
    // The upper teeth show, and the tongue's edge below.
    sweep(
      pen,
      [upperLip[0] - 6, upperLip[1] + 0.4],
      [upperLip[0] - 3, upperLip[1] + 1.4],
      [upperLip[0] - 1, upperLip[1] + 0.6],
      1.1,
      paper,
    );
    sweep(
      pen,
      jawed([9, -40.6], drop * 0.8),
      jawed([13, -41.6], drop),
      jawed([lowerLip[0] - 2.4, lowerLip[1] - 1.2], drop),
      0.8,
      tones.mid,
    );
  }
}

function drawEar(pen: Pen, { cut }: Tones): void {
  sweeps(pen, cut, [
    [[-4.4, -49], [-10.6, -58], [-4.6, -62.4], 1.15],
    [[-4.6, -62.4], [-1.6, -61], [-2.6, -55.6], 0.8],
    [[-4.8, -51.4], [-6.6, -56.6], [-4, -58.8], 0.6],
    [[-2.8, -55], [-4.6, -52.4], [-4.4, -49], 0.6],
  ]);
}

/** The cuts that turn a flat black head into a round one: the light comes from the front. */
function drawModelling(pen: Pen, features: Features, { shout }: Mood, age: Age, { cut, mid }: Tones): void {
  const drop = shout * 0.4;
  const chin = jawed(features.chin, drop);
  const jaw = (spot: Spot): Spot => jawed(spot, drop * 0.7);
  sweeps(pen, cut, [
    // The jaw, from the chin back to the ear.
    [[chin[0] - 3, chin[1] + 1.4], jaw([4, -34]), [-4.6, -45.6], 1],
    // The forehead and the ridge of the nose catch the light.
    [[10, -79], [15.4, -74.4], [features.brow[0] - 2.2, -68.4], 0.95],
    [
      [features.bridge[0] - 0.2, -59.8],
      [features.nose[0] - 4.6, features.nose[1] - 5],
      [features.nose[0] - 1.8, features.nose[1] - 1.2],
      0.45,
    ],
    [[chin[0] - 1.6, chin[1] - 2.6], [chin[0] - 2.6, chin[1] - 0.6], [chin[0] - 6, chin[1] + 0.6], 0.6],
    // The neck.
    [[-6, -43], [-1, -31], [features.throat - 2.6, -21], 0.85],
    [[-10, -38], [-7.6, -30], [-6, -23], 0.5],
  ]);
  // The cheekbone: more lines would age a face.
  sweeps(pen, cut, [[[2, -52.4], [7.6, -54.2], [12.6, -53.4], age === 'man' || age === 'old' ? 0.5 : 0.35]]);
  if (age !== 'child') sweeps(pen, mid, [[[-1.4, -40], [3, -37.6], [8.4, -36.4], 0.8]]);
  if (age === 'old')
    sweeps(pen, cut, [
      [[4, -75.6], [10, -76.8], [15.4, -74.2], 0.45],
      [[3, -72], [9.6, -73.2], [16.4, -70.6], 0.45],
      [[6.6, -60], [4.6, -59.4], [2.4, -57.6], 0.4],
      [[6.8, -62.4], [4.4, -63], [2.2, -64], 0.4],
      [[16.4, -53], [11.6, -46], [11, -39], 0.65],
      [[9, -56], [12, -54.6], [15, -55.6], 0.4],
    ]);
}

export function drawFace(pen: Pen, features: Features, age: Age, mood: Mood, tones: Tones): void {
  drawModelling(pen, features, mood, age, tones);
  drawEar(pen, tones);
  drawBrow(pen, features, mood, tones);
  drawEye(pen, mood, age, tones);
  drawNoseAndMouth(pen, features, mood, tones);
}

export function drawSpectacles(pen: Pen, { paper }: Tones): void {
  ring(pen, 13, -61.4, 5.4, 1.1, paper);
  sweeps(pen, paper, [
    [[7.6, -62.4], [1, -63], [-4.4, -60.6], 0.8],
    [[18.4, -62], [19, -63], [19.8, -62], 0.6],
  ]);
}
