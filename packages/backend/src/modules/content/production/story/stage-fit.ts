import { MapStage, PLACES, SceneStage, THINGS, type SceneBeat, type Thing } from '@knowscroll/scroll-model/stage';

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

/** On the open sea every place has its own shore, so no ship has to cross dry land. */
const withSeaForShips = (stage: MapStage): MapStage =>
  stage.land !== 'island' && stage.beats.some(({ travel }) => travel?.by === 'ship')
    ? { ...stage, land: 'open-sea' }
    : stage;

const samePicture = (one: SceneBeat, other: SceneBeat): boolean =>
  JSON.stringify({ ...one, p: '' }) === JSON.stringify({ ...other, p: '' });

/** A picture asked for twice in a row is the picture that stays, and `hold` says so. The writer is told that every page has a picture of its own. */
export const withHolds = (stage: SceneStage): SceneStage => ({
  ...stage,
  beats: stage.beats.map((beat, index): SceneBeat => {
    const before = stage.beats[index - 1];
    if (before === undefined || beat.shot === 'hold' || beat.shot === 'quote' || !samePicture(beat, before))
      return beat;
    const { p, number, label } = beat;
    return {
      p,
      shot: 'hold',
      ...(number === undefined ? {} : { number }),
      ...(label === undefined ? {} : { label }),
    };
  }),
});

/** What code can put right by itself in a stage that has the right shape. Any other stage stays as it came. */
export function fitStage(stage: unknown, thread: unknown): unknown {
  const scene = SceneStage.safeParse(stage);
  if (scene.success) return withHolds(withoutStrays(scene.data, thread));
  const map = MapStage.safeParse(stage);
  return map.success ? withSeaForShips(map.data) : stage;
}
