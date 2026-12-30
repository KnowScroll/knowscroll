import { THINGS, type ThingEntry, type ThingName } from './catalogue/index.js';
import { FACE_WORDS, FIGURE_WORDS, LOOK_WORDS } from './catalogue/look-words.js';
import type { PersonLook } from './catalogue/living.js';
import { stateWords } from './catalogue/state-words.js';
import type { MapBeat, MapStage, SceneBeat, SceneStage, Stage, Staging, Thing } from './language.js';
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
  readonly states: ReadonlyMap<string, string>;
  readonly counts: ReadonlyMap<string, number>;
}

/** The state and the count of each thing, on every beat of a stage. */
function knownIn(stage: SceneStage): readonly Known[] {
  const states = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const [id, thing] of Object.entries(stage.things)) {
    if (!('is' in thing)) continue;
    if (thing.state !== undefined) states.set(id, thing.state);
    if (thing.count !== undefined) counts.set(id, thing.count);
  }
  return stage.beats.map((beat) => {
    for (const [id, now] of Object.entries(beat.now ?? {})) {
      if (typeof now === 'number') counts.set(id, now);
      else states.set(id, now);
    }
    return { states: new Map(states), counts: new Map(counts) };
  });
}

const NOTHING_KNOWN: Known = { states: new Map(), counts: new Map() };

const withArticle = (name: string): string => `${/^[aeiou]/u.test(name) ? 'an' : 'a'} ${spoken(name)}`;
/** The thing in the look it has. Without one it is drawn in the first of its looks. */
function kindOf(name: ThingName, asked: string | undefined): string {
  const entry: ThingEntry = THINGS[name];
  const look = asked ?? entry.looks?.[0];
  if (look === undefined) return entry.words;
  const figure = FIGURE_WORDS[look as PersonLook] ?? withArticle(look);
  if (name === 'person') return figure;
  if (name === 'portrait') return `the face of ${FACE_WORDS[look as PersonLook] ?? figure}`;
  return LOOK_WORDS[name]?.[look] ?? entry.words;
}

function nameThing(id: string, thing: Thing | undefined, staging: Staging, known: Known): string {
  if (thing === undefined) return id;
  if ('drawn' in thing) return staging.drawings.find((drawing) => drawing.id === thing.drawn)?.words ?? id;
  const count = known.counts.get(id);
  const state = known.states.get(id);
  const kind = kindOf(thing.is, thing.look);
  const many = count === undefined || count < 2 ? kind : `${kind}, ${count} of them`;
  const sign = thing.sign === undefined ? '' : ` marked ${thing.sign}`;
  return inState(`${many}${sign}`, thing, state);
}

/** The name with what is seen of its state after it. */
function inState(
  named: string,
  thing: { readonly is: ThingName; readonly look?: string | undefined },
  state?: string,
): string {
  const seen = state === undefined ? '' : stateWords(thing.is, state, thing.look);
  if (!seen) return named;
  // A name that has a comma in it needs another before what follows, or the words seem to be of its last part.
  return `${named}${named.includes(',') ? ',' : ''} ${seen}`;
}

/** "the face of ", for a close look at a part. Of somebody who lies or bends all is shown (`layout/compose.ts`). */
function partIn(stage: SceneStage, beat: SceneBeat, { states }: Known): string {
  if (beat.shot !== 'close' || beat.part === undefined) return '';
  const thing = stage.things[beat.main];
  const entry: ThingEntry | undefined = thing !== undefined && 'is' in thing ? THINGS[thing.is] : undefined;
  return (states.get(beat.main) ?? '') in (entry?.wideWhen ?? {}) ? '' : `the ${spoken(beat.part)} of `;
}

function describeSceneBeat(
  stage: SceneStage,
  beat: SceneBeat,
  shown: ReadonlySet<string>,
  known: Known,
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
      return `close up, ${partIn(stage, beat, known)}${name(beat.main)}`;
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

/** The words and the number that stand in a picture. A name on the wrong person is as false as the wrong person. */
function writtenIn({ label, number }: Pick<SceneBeat, 'label' | 'number'>, name: (id: string) => string): string {
  const on = label === undefined ? '' : ` The name "${label.text}" stands on ${name(label.on)}.`;
  return `${on}${number === undefined ? '' : ` The number ${number} stands large in the picture.`}`;
}

function describeScene(stage: SceneStage, staging: Staging): readonly string[] {
  const known = knownIn(stage);
  const visible = visibleIn(stage);
  let { light, weather } = stage;
  return stage.beats.map((beat, index) => {
    light = beat.light ?? light;
    weather = beat.weather ?? weather;
    const now = known[index] ?? NOTHING_KNOWN;
    const name = (id: string): string => nameThing(id, stage.things[id], staging, now);
    const what = describeSceneBeat(stage, beat, visible[index] ?? new Set(), now, name);
    const { words } = PLACES[stage.place];
    const moon = light === 'night' && stage.moon === 'full' ? ' under a full moon' : '';
    const written = writtenIn(beat, name);
    return `${words[0]?.toUpperCase() ?? ''}${words.slice(1)} ${LIGHT[light]}${WEATHER[weather]}${moon}: ${what}.${written}`;
  });
}

function describeMapBeat(stage: MapStage, beat: MapBeat): string {
  const name = (id: string): string => stage.places[id]?.name ?? id;
  const placed = (id: string): string => {
    const where = stage.places[id]?.where;
    return where === undefined ? name(id) : `${name(id)} in the ${spoken(where)}`;
  };
  const parts = [`${LANDS[stage.land]} with ${list(beat.show.map(placed))}`];
  if (beat.travel !== undefined) parts.push(`a way from ${name(beat.travel.from)} to ${name(beat.travel.to)}`);
  if (beat.ring !== undefined) parts.push(`a circle of ${beat.ring.text} around ${name(beat.ring.around)}`);
  if (beat.villages !== undefined) parts.push(`${beat.villages} villages`);
  return `${parts.join('; ')}.${writtenIn(beat, name)}`;
}

function describeStage(stage: Stage, staging: Staging): readonly string[] {
  switch (stage.kind) {
    case 'scene':
      return describeScene(stage, staging);
    case 'map':
      return stage.beats.map((beat) => describeMapBeat(stage, beat));
    case 'sketch':
      return stage.beats.map((beat) => `${beat.shows}${writtenIn({ number: beat.number }, () => '')}`);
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

const PEOPLE: readonly ThingName[] = ['person', 'crowd', 'portrait', 'board'];

/**
 * What stands in each picture of a scene, and where. Two pictures with the same cast are the same picture to a reader, also when a person sat
 * in the one and stands in the other. A picture that is meant to stay as it is has none.
 */
export function castOfPictures(staging: Staging): Readonly<Record<string, string>> {
  return Object.fromEntries(
    staging.stages.flatMap((stage) => {
      if (stage.kind !== 'scene') return [];
      const known = knownIn(stage);
      const visible = visibleIn(stage);
      return stage.beats.flatMap((beat, index): [string, string][] => {
        if (beat.shot === 'hold' || beat.shot === 'quote' || beat.shot === 'share') return [];
        const { states, counts } = known[index] ?? NOTHING_KNOWN;
        const names = [...(visible[index] ?? [])].map((id) => {
          const thing = stage.things[id];
          const isPerson = thing !== undefined && 'is' in thing && PEOPLE.includes(thing.is);
          return nameThing(id, thing, staging, { counts, states: isPerson ? NOTHING_KNOWN.states : states });
        });
        const said = beat.number === undefined ? '' : `, with ${beat.number}`;
        return [
          [
            beat.p,
            `${partIn(stage, beat, { states, counts })}${list(names.toSorted())} ${PLACES[stage.place].words}${said}`,
          ],
        ];
      });
    }),
  );
}
