import { THINGS, type ThingEntry } from './catalogue/index.js';
import type { BenchBeat, MapBeat, MapStage, Move, SceneBeat, SceneStage, Stage, Staging, Thing } from './language.js';
import { PLACES } from './places.js';
import { visibleIn } from './check/scene.js';

/** The words for a screen reader and for the text version of a Scroll. Code writes them from the scene, so they are always true to it. */
const WEATHER = {
  clear: '',
  rain: ' in the rain',
  storm: ' in a storm',
  snow: ' in the snow',
  fog: ' in fog',
  smoke: ' under smoke',
} as const;
const LIGHT = { dawn: 'at dawn', day: 'by day', dusk: 'at dusk', night: 'at night' } as const;
const LANDS: Readonly<Record<MapStage['land'], string>> = {
  inland: 'A map of the land',
  'coast-north': 'A map of a coast',
  'coast-east': 'A map of a coast',
  'coast-south': 'A map of a coast',
  'coast-west': 'A map of a coast',
  island: 'A map of an island',
  'open-sea': 'A map of the sea',
};

const list = (words: readonly string[]): string =>
  words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;
const spoken = (name: string): string => name.replaceAll('-', ' ');

interface Known {
  readonly states: Map<string, string>;
  readonly counts: Map<string, number>;
}

function nameThing(id: string, thing: Thing | undefined, staging: Staging, known: Known): string {
  if (thing === undefined) return id;
  if ('drawn' in thing) return staging.drawings.find((drawing) => drawing.id === thing.drawn)?.words ?? id;
  const entry: ThingEntry = THINGS[thing.is];
  const count = known.counts.get(id);
  const state = known.states.get(id);
  // A look says more than the thing: "a keeper" and not "a person".
  const kind = thing.is === 'person' && thing.look !== undefined ? `a ${spoken(thing.look)}` : entry.words;
  const many = count === undefined || count < 2 ? kind : `${count} times ${kind}`;
  const sign = thing.sign === undefined ? '' : ` marked ${thing.sign}`;
  return `${many}${sign}${state === undefined ? '' : `, ${spoken(state)}`}`;
}

function describeSceneBeat(
  stage: SceneStage,
  beat: SceneBeat,
  shown: ReadonlySet<string>,
  name: (id: string) => string,
): string {
  switch (beat.shot) {
    case 'alone':
    case 'many':
      return name(beat.main);
    case 'meet':
      return `${name(beat.left)} faces ${name(beat.right)}`;
    case 'approach':
      return `${name(beat.from)} comes up behind ${name(beat.main)}`;
    case 'beside':
      return `${name(beat.small)} beside ${name(beat.main)}`;
    case 'wide':
    case 'line-up':
      return list(beat.things.map(name));
    case 'close':
      return `close up, ${beat.part === undefined ? '' : `the ${spoken(beat.part)} of `}${name(beat.main)}`;
    case 'in-hand':
      return `${name(beat.main)}, in an open hand`;
    case 'share':
      return `a hundred people, ${beat.part} of them in the light${beat.then === undefined ? '' : `, then ${beat.then.part}`}`;
    case 'quote':
      return 'the picture goes dark behind the words';
    case 'hold':
      return list([...shown].map(name));
  }
}

function describeScene(stage: SceneStage, staging: Staging): readonly string[] {
  const known: Known = { states: new Map(), counts: new Map() };
  for (const [id, thing] of Object.entries(stage.things)) {
    if (!('is' in thing)) continue;
    if (thing.state !== undefined) known.states.set(id, thing.state);
    if (thing.count !== undefined) known.counts.set(id, thing.count);
  }
  const visible = visibleIn(stage);
  let { light, weather } = stage;
  return stage.beats.map((beat, index) => {
    for (const [id, now] of Object.entries(beat.now ?? {})) {
      if (typeof now === 'number') known.counts.set(id, now);
      else known.states.set(id, now);
    }
    light = beat.light ?? light;
    weather = beat.weather ?? weather;
    const what = describeSceneBeat(stage, beat, visible[index] ?? new Set(), (id) =>
      nameThing(id, stage.things[id], staging, known),
    );
    const { words } = PLACES[stage.place];
    return `${words[0]?.toUpperCase() ?? ''}${words.slice(1)} ${LIGHT[light]}${WEATHER[weather]}: ${what}.`;
  });
}

function describeMapBeat(stage: MapStage, beat: MapBeat): string {
  const name = (id: string): string => stage.places[id]?.name ?? id;
  const parts = [`${LANDS[stage.land]} with ${list(beat.show.map(name))}`];
  if (beat.travel !== undefined) parts.push(`a way from ${name(beat.travel.from)} to ${name(beat.travel.to)}`);
  if (beat.ring !== undefined) parts.push(`a circle of ${beat.ring.text} around ${name(beat.ring.around)}`);
  if (beat.villages !== undefined) parts.push(`${beat.villages} villages`);
  return `${parts.join('; ')}.`;
}

function describeMove(move: Move): string {
  const part = `the ${spoken(move.part)}`;
  switch (move.do) {
    case 'slide':
      return `${part} moves`;
    case 'turn':
      return `${part} turns`;
    case 'bend':
      return `${part} is pulled`;
    case 'grow':
      return `${part} changes its size`;
    case 'become':
      return `${part} is now ${spoken(move.state)}`;
    case 'show':
      return `${part} appears`;
    case 'hide':
      return `${part} is gone`;
  }
}
const describeBenchBeat = (words: string, beat: BenchBeat): string => {
  const moves = (beat.moves ?? []).map(describeMove);
  return moves.length === 0 ? `${words}.` : `${words}: ${list(moves)}.`;
};

function describeStage(stage: Stage, staging: Staging): readonly string[] {
  switch (stage.kind) {
    case 'scene':
      return describeScene(stage, staging);
    case 'map':
      return stage.beats.map((beat) => describeMapBeat(stage, beat));
    case 'bench':
      return stage.beats.map((beat) => describeBenchBeat(stage.words, beat));
  }
}

/** What each picture shows, in one sentence for each paragraph. */
export function describeStaging(staging: Staging): Readonly<Record<string, string>> {
  return Object.fromEntries(
    staging.stages.flatMap((stage) => {
      const sentences = describeStage(stage, staging);
      return stage.beats.map((beat, index) => [beat.p, sentences[index] ?? ''] as const);
    }),
  );
}
