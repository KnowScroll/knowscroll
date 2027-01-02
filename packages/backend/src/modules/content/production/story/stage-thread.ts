import { canStandOn, misfitsInRow } from '@knowscroll/scroll-model/admission';
import { MapStage, SceneStage, THINGS, type SceneBeat, type Thing } from '@knowscroll/scroll-model/stage';

const LONGEST_ID = 24;
const MOST_IN_A_VIEW = 5;
const canBeYellow = (thing: Thing): boolean =>
  !('is' in thing) || ('canBeThread' in THINGS[thing.is] && THINGS[thing.is].canBeThread === true);

/** The same beat with another name for one of its things, wherever it stands. */
function renamed(beat: SceneBeat, from: string, to: string): SceneBeat {
  const name = (id: string): string => (id === from ? to : id);
  const { now, label } = beat;
  const common = {
    ...(now === undefined
      ? {}
      : { now: Object.fromEntries(Object.entries(now).map(([id, state]) => [name(id), state])) }),
    ...(label === undefined ? {} : { label: { ...label, on: name(label.on) } }),
  };
  switch (beat.shot) {
    case 'alone':
    case 'many':
    case 'close':
    case 'in-hand':
      return { ...beat, ...common, main: name(beat.main) };
    case 'meet':
      return { ...beat, ...common, left: name(beat.left), right: name(beat.right) };
    case 'approach':
      return { ...beat, ...common, main: name(beat.main), from: name(beat.from) };
    case 'beside':
      return { ...beat, ...common, main: name(beat.main), small: name(beat.small) };
    case 'wide':
    case 'line-up':
      return { ...beat, ...common, things: beat.things.map(name) };
    case 'share':
    case 'quote':
    case 'hold':
      return { ...beat, ...common };
  }
}

/**
 * A clip is traded for a truck, and the writer calls the truck "clip". A truck has nothing yellow on it, so on this stage it gets a name of
 * its own and the thread is not there.
 */
function withoutFalseThread(stage: SceneStage, thread: string): SceneStage {
  const thing = stage.things[thread];
  if (thing === undefined || canBeYellow(thing)) return stage;
  const own = `${thread.slice(0, LONGEST_ID - 5)}-here`;
  return {
    ...stage,
    things: Object.fromEntries(Object.entries(stage.things).map(([id, each]) => [id === thread ? own : id, each])),
    beats: stage.beats.map((beat) => renamed(beat, thread, own)),
  };
}

/** The same picture with one thing more in it; null when the shot has no room for it. */
function joinedBy(beat: SceneBeat, id: string): SceneBeat | null {
  const { p, light, weather, now, number, label } = beat;
  const common = Object.fromEntries(
    Object.entries({ light, weather, now, number, label }).filter(([, value]) => value !== undefined),
  );
  switch (beat.shot) {
    case 'alone':
    case 'many':
    case 'close':
    case 'in-hand':
      return { p, ...common, shot: 'beside', main: beat.main, small: id };
    case 'meet':
      return { p, ...common, shot: 'wide', things: [beat.left, id, beat.right] };
    case 'approach':
      return { p, ...common, shot: 'wide', things: [beat.from, beat.main, id] };
    case 'beside':
      return { p, ...common, shot: 'wide', things: [beat.main, beat.small, id] };
    case 'wide':
    case 'line-up':
      return beat.things.length < MOST_IN_A_VIEW ? { ...beat, things: [...beat.things, id] } : null;
    case 'share':
    case 'quote':
    case 'hold':
      return null;
  }
}
const names = (beat: SceneBeat): readonly string[] => {
  switch (beat.shot) {
    case 'alone':
    case 'many':
    case 'close':
    case 'in-hand':
      return [beat.main];
    case 'meet':
      return [beat.left, beat.right];
    case 'approach':
      return [beat.main, beat.from];
    case 'beside':
      return [beat.main, beat.small];
    case 'wide':
    case 'line-up':
      return beat.things;
    case 'share':
    case 'quote':
    case 'hold':
      return [];
  }
};

/** A row that would draw one of them in the wrong size is a wide view of the same things. */
function inItsSize(beat: SceneBeat, things: SceneStage['things']): SceneBeat {
  if (beat.shot !== 'line-up') return beat;
  const names = beat.things.flatMap((id) => {
    const thing = things[id];
    return thing !== undefined && 'is' in thing ? [thing.is] : [];
  });
  return misfitsInRow(names).size > 0 ? { ...beat, shot: 'wide' } : beat;
}

/** Puts the thread into this picture when it stands on this stage or can stand here too, and the shot has room for it. */
function withThreadIn(stage: SceneStage, at: number, thread: string, thing: Thing): SceneStage {
  const beat = stage.beats.at(at);
  if (beat === undefined || names(beat).includes(thread)) return stage;
  if (!(thread in stage.things) && 'is' in thing && !canStandOn(thing, stage)) return stage;
  const joined = joinedBy(beat, thread);
  if (joined === null) return stage;
  const place = at < 0 ? stage.beats.length + at : at;
  const things = { [thread]: thing, ...stage.things };
  return {
    ...stage,
    things,
    beats: stage.beats.map((each, index) => (index === place ? inItsSize(joined, things) : each)),
  };
}

/**
 * The thing that is yellow. When the writer names one that has nothing yellow on it wherever it stands, such as a cloth, or one that stands
 * nowhere under that name, the story still needs one: then it is the thing that can be yellow and stands on the most stages.
 */
export function threadThatCanBe(stages: readonly unknown[], thread: string): string {
  const things = stages.flatMap((stage) => {
    const scene = SceneStage.safeParse(stage);
    return scene.success ? Object.entries(scene.data.things) : [];
  });
  const named = things.filter(([id]) => id === thread);
  const isPlace = stages.some((stage) => {
    const map = MapStage.safeParse(stage);
    return map.success && thread in map.data.places;
  });
  if (isPlace || named.some(([, thing]) => canBeYellow(thing))) return thread;
  const others = things.filter(([, thing]) => canBeYellow(thing)).map(([id]) => id);
  const often = (id: string): number => others.filter((other) => other === id).length;
  return others.toSorted((one, other) => often(other) - often(one))[0] ?? thread;
}

/**
 * The yellow thing opens the story and closes it. A writer who changes the thread in a repair forgets to show it there; when it is a thing of
 * this story that the picture has room for, it is put in, and nobody has to be asked.
 */
export function withThread(stages: readonly unknown[], thread: unknown): readonly unknown[] {
  if (typeof thread !== 'string') return stages;
  const scenes = stages.map((stage) => {
    const scene = SceneStage.safeParse(stage);
    return scene.success ? withoutFalseThread(scene.data, thread) : null;
  });
  const thing = scenes.flatMap((scene) => scene?.things[thread] ?? [])[0];
  return stages.map((stage, index) => {
    let scene = scenes[index] ?? null;
    if (scene === null) return stage;
    if (thing === undefined) return scene;
    if (index === 0) scene = withThreadIn(scene, 0, thread, thing);
    if (index === stages.length - 1) scene = withThreadIn(scene, -1, thread, thing);
    return scene;
  });
}
