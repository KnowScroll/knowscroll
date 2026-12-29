import {
  BenchStage,
  fitBench,
  PLACES,
  SceneStage,
  THINGS,
  type SceneBeat,
  type Stroke,
  type Thing,
} from '@knowscroll/scroll-model/stage';
import { withPossibleMoves } from './stage-bends.js';

/** A ship or a palace: something no room can hold. */
const isTooLargeForRooms = (thing: Thing): boolean =>
  'is' in thing && ('outside' in THINGS[thing.is] || THINGS[thing.is].rest === 'water');

/** What a picture cannot do without: the things its shot is about, or a view that would be left with one thing alone. */
function needs(beat: SceneBeat, id: string): boolean {
  switch (beat.shot) {
    case 'alone':
    case 'many':
    case 'close':
    case 'in-hand':
      return beat.main === id;
    case 'meet':
      return beat.left === id || beat.right === id;
    case 'approach':
      return beat.main === id || beat.from === id;
    case 'beside':
      return beat.main === id || beat.small === id;
    case 'wide':
    case 'line-up':
      return beat.things.includes(id) && beat.things.length <= 2;
    case 'share':
    case 'quote':
    case 'hold':
      return false;
  }
}

function withoutThing(beat: SceneBeat, id: string): SceneBeat {
  const { now, label, ...rest } = beat;
  const left = Object.entries(now ?? {}).filter(([changed]) => changed !== id);
  const kept = {
    ...rest,
    ...(left.length === 0 ? {} : { now: Object.fromEntries(left) }),
    ...(label === undefined || label.on === id ? {} : { label }),
  };
  return kept.shot === 'wide' || kept.shot === 'line-up'
    ? { ...kept, things: kept.things.filter((each) => each !== id) }
    : kept;
}

/** Leaves out a building that somebody put inside a room, as long as every picture still has what it is about. */
function withoutStrays(stage: SceneStage, thread: unknown): SceneStage {
  if (PLACES[stage.place].setting !== 'indoors') return stage;
  const strays = Object.entries(stage.things)
    .filter(([id, thing]) => id !== thread && isTooLargeForRooms(thing))
    .map(([id]) => id)
    .filter((id) => !stage.beats.some((beat) => needs(beat, id)));
  return strays.reduce(
    (left, id): SceneStage => ({
      ...left,
      things: Object.fromEntries(Object.entries(left.things).filter(([each]) => each !== id)),
      beats: left.beats.map((beat) => withoutThing(beat, id)),
    }),
    stage,
  );
}

/** The thread is yellow and nothing else is: a model that draws two wires makes both yellow, and one of them has to be the other. */
function withOneYellow(stage: BenchStage, thread: unknown): BenchStage {
  const inked = (stroke: Stroke): Stroke =>
    'tone' in stroke && stroke.tone === 'thread' ? { ...stroke, tone: 'ink' } : stroke;
  const lit = (stroke: Stroke): Stroke =>
    'tone' in stroke && stroke.tone === 'ink' ? { ...stroke, tone: 'thread' } : stroke;
  return {
    ...stage,
    parts: stage.parts.map((part) => {
      if (!('strokes' in part)) return part;
      if (part.id !== thread) return { ...part, strokes: part.strokes.map(inked) };
      const isYellow = part.strokes.some((stroke) => 'tone' in stroke && stroke.tone === 'thread');
      return isYellow ? part : { ...part, strokes: part.strokes.map(lit) };
    }),
  };
}

/** What code can put right by itself in a stage that has the right shape. Any other stage stays as it came. */
export function fitStage(stage: unknown, thread: unknown): unknown {
  const bench = BenchStage.safeParse(stage);
  if (bench.success) return fitBench(withOneYellow(withPossibleMoves(bench.data), thread));
  const scene = SceneStage.safeParse(stage);
  return scene.success ? withoutStrays(scene.data, thread) : stage;
}
