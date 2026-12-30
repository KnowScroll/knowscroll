import {
  isOfYear,
  THING_NAMES,
  THINGS,
  yearsInWords,
  yearsOf,
  type ThingEntry,
  type ThingName,
} from '../catalogue/index.js';
import type { Drawing } from '../drawing.js';
import type { LibraryThing, SceneBeat, SceneStage, Thing } from '../language.js';
import { STAGE_LIMITS } from '../language.js';
import { PLACE_NAMES, PLACES, settingOf, type PlaceEntry } from '../places.js';
import type { Faults } from './fault.js';
import type { StagedParagraph } from './fault.js';
import { misfitsInRow } from './row.js';
import { saysNumber, saysWords } from './said.js';

/** The things a beat names, by slot. A `hold` or a `quote` names none: what stood there stays. */
export function slotsOf(beat: SceneBeat): Readonly<Record<string, string>> {
  switch (beat.shot) {
    case 'alone':
    case 'many':
    case 'close':
    case 'in-hand':
      return { main: beat.main };
    case 'meet':
      return { left: beat.left, right: beat.right };
    case 'approach':
      return { main: beat.main, from: beat.from };
    case 'beside':
      return { main: beat.main, small: beat.small };
    case 'wide':
    case 'line-up':
      return Object.fromEntries(beat.things.map((id, index) => [`things.${index}`, id]));
    case 'share':
    case 'quote':
    case 'hold':
      return {};
  }
}

/** The ids in the picture of each beat, with what a `hold` keeps. */
export function visibleIn(stage: SceneStage): readonly ReadonlySet<string>[] {
  let shown: ReadonlySet<string> = new Set();
  return stage.beats.map((beat) => {
    if (beat.shot !== 'hold' && beat.shot !== 'quote') shown = new Set(Object.values(slotsOf(beat)));
    return shown;
  });
}

function checkEntry(thing: LibraryThing, entry: ThingEntry, faults: Faults): void {
  if (thing.look !== undefined) {
    const looks: readonly string[] = entry.looks ?? [];
    faults.at('look').need(looks.includes(thing.look), `"${thing.is}" has no look "${thing.look}"`, looks);
  }
  if (thing.state !== undefined) {
    faults
      .at('state')
      .need(entry.states.includes(thing.state), `"${thing.is}" has no state "${thing.state}"`, entry.states);
  }
  if (thing.count !== undefined) checkCount(thing, entry, thing.count, faults.at('count'));
  if (thing.sign !== undefined) {
    const letters = entry.lettering ?? 0;
    faults
      .at('sign')
      .need(
        thing.sign.length <= letters,
        letters === 0 ? `"${thing.is}" has nothing to write on` : `the sign holds ${letters} letters`,
      );
  }
}
function checkCount(thing: LibraryThing, entry: ThingEntry, count: number, faults: Faults): void {
  const [least, most] = entry.count ?? [1, 120];
  faults.need(count >= least && count <= most, `"${thing.is}" can be counted from ${least} to ${most}`);
}

/** The places on the water that there are in this year. */
const waters = (year: number | undefined): string =>
  PLACE_NAMES.filter((name) => {
    const { years }: PlaceEntry = PLACES[name];
    return settingOf(name) === 'water' && (year === undefined || isOfYear(years, year));
  }).join(' or ');

/** Why a thing cannot be in this place, or null when it can. */
function misplaced(thing: LibraryThing, { place, year }: Pick<SceneStage, 'place' | 'year'>): string | null {
  const entry: ThingEntry = THINGS[thing.is];
  const { setting } = PLACES[place];
  if (place === 'body' && entry.ofBody !== true) return `"${thing.is}" is not inside a body`;
  if (setting === 'indoors' && (entry.outside === true || entry.rest === 'water'))
    return `"${thing.is}" cannot be in a room: change the place or the thing`;
  const isDry = place !== 'beach' && place !== 'ice' && place !== 'cliff';
  if (setting === 'outdoors' && entry.rest === 'water' && isDry)
    return `"${thing.is}" needs water: use the place ${waters(year)}`;
  return null;
}

/** Whether a thing of the library can stand on this stage: in its place and in its year. */
export function canStandOn(thing: LibraryThing, { place, year }: Pick<SceneStage, 'place' | 'year'>): boolean {
  const look = thing.look ?? THINGS[thing.is].looks?.[0];
  return misplaced(thing, { place, year }) === null && (year === undefined || isOfYear(yearsOf(thing.is, look), year));
}

/** Nothing stands in a picture before it was made, or long after it was gone. */
function checkYear(stage: SceneStage, faults: Faults): void {
  const { year } = stage;
  if (year === undefined) return;
  const place: PlaceEntry = PLACES[stage.place];
  const sameKind = PLACE_NAMES.filter((name) => {
    const other: PlaceEntry = PLACES[name];
    return settingOf(name) === place.setting && isOfYear(other.years, year);
  });
  if (place.years !== undefined && !isOfYear(place.years, year))
    faults
      .at('place')
      .add(`"${stage.place}" is of ${yearsInWords(place.years)}, and this stage plays in ${year}`, sameKind);
  for (const [id, thing] of Object.entries(stage.things)) {
    if ('drawn' in thing) continue;
    const looks = THINGS[thing.is].looks ?? [];
    const look = thing.look ?? looks[0];
    const years = yearsOf(thing.is, look);
    if (years === undefined || isOfYear(years, year)) continue;
    const called = look === undefined ? `"${thing.is}"` : `"${thing.is}" as "${look}"`;
    const fitting = looks.filter((each) => isOfYear(yearsOf(thing.is, each), year));
    faults
      .at('things', id)
      .add(
        `${called} is of ${yearsInWords(years)}, and this stage plays in ${year}: ${fitting.length === 0 ? 'show something else' : 'take a look that fits'}`,
        fitting,
      );
  }
}

function checkThings(stage: SceneStage, drawings: readonly Drawing[], faults: Faults): void {
  const made = drawings.map((drawing) => drawing.id);
  for (const [id, thing] of Object.entries(stage.things)) {
    const where = faults.at('things', id);
    if ('drawn' in thing) {
      where.at('drawn').need(made.includes(thing.drawn), `there is no drawing "${thing.drawn}"`, made);
      continue;
    }
    checkEntry(thing, THINGS[thing.is], where);
    const why = misplaced(thing, stage);
    if (why !== null) where.add(why);
  }
}

function checkChange(id: string, now: string | number, thing: Thing | undefined, faults: Faults): void {
  if (thing === undefined) return faults.add(`there is no thing "${id}" in this stage`);
  if ('drawn' in thing) return faults.add(`"${id}" was drawn for this story and has no states`);
  const entry: ThingEntry = THINGS[thing.is];
  if (typeof now === 'number') return checkCount(thing, entry, now, faults);
  faults.need(entry.states.includes(now), `"${thing.is}" has no state "${now}"`, entry.states);
}

function checkRow(ids: readonly string[], stage: SceneStage, faults: Faults): void {
  const kindOf = (id: string): ThingName | undefined => {
    const thing = stage.things[id];
    return thing === undefined || 'drawn' in thing ? undefined : thing.is;
  };
  const misfits = misfitsInRow(ids.map(kindOf).filter((name) => name !== undefined));
  ids.forEach((id, index) => {
    const name = kindOf(id);
    if (name === undefined || !misfits.has(name)) return;
    faults
      .at('things', index)
      .add(
        `in a line-up everything is drawn equally large, and "${id}" would have the wrong size beside the others: use the shot wide, or beside`,
      );
  });
}

/** A hand is as large as a whole person. Beside one it is a giant's, cut off at the wrist. */
function checkHand(ids: readonly string[], { things }: SceneStage, faults: Faults): void {
  const names = ids
    .map((id) => things[id])
    .map((thing) => (thing !== undefined && 'is' in thing ? thing.is : undefined));
  const hasPeople = names.some((name) => name === 'person' || name === 'crowd' || name === 'rider');
  faults.need(
    !names.includes('hand') || !hasPeople,
    'a hand is drawn as large as a whole person, so never both in one picture: let the person do it, or show the hand alone with the thing',
  );
}

/** Rules that only one kind of shot has. */
function checkShot(beat: SceneBeat, stage: SceneStage, paragraph: StagedParagraph, faults: Faults): void {
  switch (beat.shot) {
    case 'close': {
      const thing = stage.things[beat.main];
      if (beat.part === undefined || thing === undefined) return;
      const parts = 'is' in thing ? Object.keys(THINGS[thing.is].parts ?? {}) : [];
      faults
        .at('part')
        .need(
          parts.includes(beat.part),
          `"${beat.main}" has no part "${beat.part}"; leave the part out or choose one`,
          parts,
        );
      return;
    }
    case 'in-hand': {
      const thing = stage.things[beat.main];
      if (thing === undefined || 'drawn' in thing) return;
      faults
        .at('main')
        .need(THINGS[thing.is].rest === 'table', `"${thing.is}" is too large for a hand: use the shot alone`);
      return;
    }
    case 'share':
      faults.at('part').need(saysNumber(paragraph.text, String(beat.part)), `the paragraph does not say ${beat.part}`);
      if (beat.when !== undefined)
        faults.at('when').need(saysWords(paragraph.text, beat.when), `the paragraph does not say "${beat.when}"`);
      if (beat.then === undefined) return;
      faults
        .at('then', 'part')
        .need(saysNumber(paragraph.text, String(beat.then.part)), `the paragraph does not say ${beat.then.part}`);
      faults
        .at('then', 'when')
        .need(saysWords(paragraph.text, beat.then.when), `the paragraph does not say "${beat.then.when}"`);
      return;
    case 'line-up':
      checkRow(beat.things, stage, faults);
      return;
    case 'alone':
    case 'meet':
    case 'approach':
    case 'beside':
    case 'wide':
    case 'many':
    case 'quote':
    case 'hold':
      return;
  }
}

export function checkScene(
  stage: SceneStage,
  drawings: readonly Drawing[],
  paragraphs: ReadonlyMap<string, StagedParagraph>,
  faults: Faults,
): void {
  checkThings(stage, drawings, faults);
  checkYear(stage, faults);
  const ids = Object.keys(stage.things);
  stage.beats.forEach((beat, index) => {
    const where = faults.at('beats', index);
    const slots = Object.entries(slotsOf(beat));
    for (const [slot, id] of slots)
      where.at(slot).need(ids.includes(id), `there is no thing "${id}" in this stage`, ids);
    where.need(new Set(slots.map(([, id]) => id)).size === slots.length, 'the same thing stands here twice');
    checkHand(
      slots.map(([, id]) => id),
      stage,
      where,
    );
    for (const [id, now] of Object.entries(beat.now ?? {})) checkChange(id, now, stage.things[id], where.at('now', id));
    if (index === 0) where.need(beat.shot !== 'hold', 'a stage cannot begin with hold: there is no picture to keep');
    const paragraph = paragraphs.get(beat.p);
    if (paragraph === undefined) return;
    where.need(
      (beat.shot === 'quote') === paragraph.quote,
      paragraph.quote ? 'this paragraph is a quotation: use the shot quote' : 'only a quotation has the shot quote',
    );
    checkShot(beat, stage, paragraph, where);
  });
  checkHolds(stage, faults);
}

function checkHolds(stage: SceneStage, faults: Faults): void {
  let held = 0;
  stage.beats.forEach((beat, index) => {
    held = beat.shot === 'hold' ? held + 1 : 0;
    faults
      .at('beats', index)
      .need(
        held <= STAGE_LIMITS.holdsInARow,
        `the picture stays still for more than ${STAGE_LIMITS.holdsInARow} paragraphs: show something`,
      );
  });
}

/** The names of things that may be the yellow one, for the list of choices. */
export const THREAD_THINGS: readonly string[] = THING_NAMES.filter((name) => THINGS[name].canBeThread === true);
