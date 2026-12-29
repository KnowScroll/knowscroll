import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { drawFigure, type Layers } from './figure.js';
import { hatPlace } from './hat-place.js';
import { HELD } from './held.js';
import { POSES, type Clock } from './poses.js';
import { PROPS } from './props.js';
import type { Scene } from './scene.js';
import { blend, solve, type Limb, type Pose } from './skeleton.js';
import { drawHammering } from './tools.js';
import { wardrobeOf, type Wardrobe } from './wardrobe.js';

export interface Person {
  readonly look: string;
  /** How far the person is in each state, by the names of the catalogue. */
  readonly is: (state: string) => number;
  readonly time: number;
  readonly travelled: number;
  readonly seed: number;
  readonly tones: Tones;
}

/** A thing in the hand is only carried while the hands have nothing else to do. */
const HANDS_FREE = ['standing', 'walking', 'looking-up'] as const;
/** In these the back lies down, and age bends it no further. */
const DOWN = ['lying', 'asleep', 'falling', 'bowing'] as const;

const mixLimb = (from: Limb, to: Limb, share: number): Limb => [
  from[0] + (to[0] - from[0]) * share,
  from[1] + (to[1] - from[1]) * share,
];

interface Weighted {
  readonly state: string;
  readonly weight: number;
}

function poseOf(person: Person, wardrobe: Wardrobe, active: readonly Weighted[], holding: number): Pose {
  // A short person takes shorter steps, so more of them over the same ground.
  const clock: Clock = { time: person.time, travelled: person.travelled / wardrobe.height, seed: person.seed };
  const mixed = blend(active.map(({ state, weight }) => [(POSES[state] ?? POSES.standing!)(clock), weight]));
  const bent = wardrobe.stoop * (1 - DOWN.reduce((sum, state) => sum + person.is(state), 0));
  const stooped = { ...mixed, torso: mixed.torso + bent, head: mixed.head - bent * 0.7 };
  if (holding <= 0 || wardrobe.held === 'nothing') return stooped;
  return { ...stooped, nearArm: mixLimb(stooped.nearArm, HELD[wardrobe.held].arm, holding) };
}

/** Draws something a state brings with it, as faint as the state is far. */
function faded(pen: Pen, weight: number, draw: () => void): void {
  if (weight <= 0.02) return;
  pen.save();
  pen.fade(Math.min(1, weight * 1.25));
  draw();
  pen.restore();
}

function layersOf(
  person: Person,
  wardrobe: Wardrobe,
  active: readonly Weighted[],
  holding: number,
  scene: Scene,
): Layers & { readonly over: (pen: Pen) => void } {
  const item = wardrobe.held === 'nothing' ? undefined : HELD[wardrobe.held];
  const props = (pen: Pen, layer: 'behind' | 'onBody' | 'inHand' | 'over'): void => {
    for (const { state, weight } of active) {
      const draw = PROPS[state]?.[layer];
      if (draw !== undefined) faded(pen, weight, () => draw(pen, scene));
    }
  };
  return {
    behind: (pen) => {
      faded(pen, holding, () => item?.behind?.(pen, scene.joints, scene.tones));
      props(pen, 'behind');
    },
    onBody: (pen) => props(pen, 'onBody'),
    inHand: (pen) => {
      faded(pen, holding, () => item?.inHand?.(pen, scene.joints, scene.tones));
      faded(pen, person.is('cheering'), () => item?.raised?.(pen, scene.joints, scene.tones));
      faded(pen, person.is('hammering'), () => drawHammering(pen, scene));
      props(pen, 'inHand');
    },
    over: (pen) => props(pen, 'over'),
  };
}

/** A person with their feet on 0, facing right, 46 high when grown and standing. */
export function drawPerson(pen: Pen, person: Person): void {
  const wardrobe = wardrobeOf(person.look);
  const active = Object.keys(POSES)
    .map((state) => ({ state, weight: person.is(state) }))
    .filter(({ weight }) => weight > 0);
  if (active.length === 0) active.push({ state: 'standing', weight: 1 });
  const holding = Math.min(
    1,
    HANDS_FREE.reduce((sum, state) => sum + person.is(state), 0),
  );
  const joints = solve(poseOf(person, wardrobe, active, holding));
  const scene: Scene = { joints, tones: person.tones, time: person.time };
  const layers = layersOf(person, wardrobe, active, holding, scene);
  pen.save();
  pen.scale(wardrobe.height);
  drawFigure(
    pen,
    {
      joints,
      wardrobe,
      tones: person.tones,
      wind: Math.min(1, person.is('running') + person.is('falling') * 0.6 + person.is('walking') * 0.2),
      time: person.time,
      hat: hatPlace(joints, wardrobe, person.is),
      point: person.is('pointing'),
      spread: person.is('waving'),
    },
    layers,
  );
  layers.over(pen);
  pen.restore();
}
