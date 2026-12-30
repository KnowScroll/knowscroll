import { BACKDROPS, THING_NOTES } from '@knowscroll/scroll-model/producer';
import {
  DIRECTIONS,
  LANDS,
  LIGHTS,
  MAP_LOOKS,
  MAP_STATES,
  PERSON_LOOKS,
  PLACE_NAMES,
  PLACES,
  SHEETS,
  STAGE_LIMITS,
  THING_NAMES,
  THINGS,
  TRAVELLERS,
  WEATHERS,
  yearsInWords,
  yearsOf,
  type PlaceEntry,
  type ThingEntry,
  type ThingName,
} from '@knowscroll/scroll-model/stage';

/** The stage language as text for a model. The lists come from the language itself, so the guide cannot promise what the checker refuses. */

const either = (choices: readonly string[]): string => choices.join(' | ');
const plainly = (name: string): string => name.replaceAll('-', ' ');

/** Each look, with its years when it is not of any time. */
const lookOf = (name: ThingName, look: string): string => {
  const years = yearsOf(name, look);
  return years === undefined ? look : `${look} (${yearsInWords(years)})`;
};

/**
 * The guide has to fit its role, so the looks of a person and their years are listed once: a portrait has the same ones, and a crowd
 * may be any one of them.
 */
function looksOf(name: ThingName, looks: readonly string[]): string {
  if (name === 'portrait') return 'the looks of person, with their years';
  if (name !== 'crowd') return either(looks.map((look) => lookOf(name, look)));
  const mixes = looks.filter((look) => !(PERSON_LOOKS as readonly string[]).includes(look));
  return `${either(mixes.map((look) => lookOf(name, look)))}, or any look of a person, of that person's time`;
}

/** What is left of the words for a thing when they say no more than its name: "a cow", "the moon", "clouds". */
const SAID_BY_NAME: ReadonlySet<string> = new Set(['', 'a ', 'an ', 'the ', 's']);

function thingLine(name: ThingName, entry: ThingEntry): string {
  const always = yearsOf(name, undefined);
  const told = [
    `state: ${either(entry.states)}`,
    ...(entry.looks === undefined ? [] : [`look: ${looksOf(name, entry.looks)}`]),
    ...(entry.count === undefined ? [] : [`count: ${entry.count.join(' to ')}`]),
    ...(entry.lettering === undefined ? [] : [`sign: up to ${String(entry.lettering)} letters`]),
    ...(entry.parts === undefined ? [] : [`parts: ${Object.keys(entry.parts).join(', ')}`]),
    ...(entry.canBeThread === true ? ['thread'] : []),
    ...(entry.outside === true ? ['only outdoors'] : []),
    ...(always === undefined ? [] : [yearsInWords(always)]),
  ];
  const note = THING_NOTES[name];
  const said = SAID_BY_NAME.has(entry.words.replace(plainly(name), '')) ? name : `${name}: ${entry.words}`;
  return `- ${said}${note === undefined ? '' : ` (${note})`}. ${told.join('; ')}`;
}

const thingsWhere = (wanted: (entry: ThingEntry) => boolean): string =>
  THING_NAMES.filter((name) => wanted(THINGS[name]))
    .map((name) => thingLine(name, THINGS[name]))
    .join('\n');

const placeLines = (): string =>
  PLACE_NAMES.map((name) => {
    const { setting, years }: PlaceEntry = PLACES[name];
    const behind = BACKDROPS[name];
    return [
      `  ${name}: ${setting}`,
      ...(behind === undefined ? [] : [behind]),
      ...(years === undefined ? [] : [yearsInWords(years)]),
    ].join('; ');
  }).join('\n');

const L = STAGE_LIMITS;

const SCENES = `SCENES: people and things in a place.
{"kind": "scene", "place": "road", "year": 1750, "light": "dusk", "weather": "clear", "things": {"money": {"is": "coach", "state": "loaded"}, "riders": {"is": "rider", "look": "robber"}}, "beats": [...]}
- "things" names everything the stage uses, once, with the state it starts in, which is what it does on its first page. The key is your own short word for it. At most ${String(L.thingsPerStage)}.
- Each beat: {"p": "p2", "shot": "approach", "main": "money", "from": "riders", "now": {"riders": "running"}}
- The shot decides position and size: you give neither.
  alone (main): one thing, large.
  meet (left, right): two things face each other.
  approach (main, from): "from" comes up behind "main": it follows, chases, arrives.
  beside (main, small): someone small beside something huge.
  wide (things: 2 to 5): the place with all of them in it, all small: for arriving somewhere, not for what happens. At most one page in four.
  line-up (things: 2 to 6, no crowd): a row, read from left to right.
  many (main): a great number of one thing. Give the number in "now". Only for things with a count.
  close (main, part): the picture moves close to one part.
  in-hand (main): a small thing in an open hand.
  share (part, when, then): some of a hundred people inside the light: {"shot": "share", "part": 17, "when": "1801", "then": {"part": 54, "when": "1891"}}. Only for a percentage in the text. "inside": "town" puts them inside a town wall.
  quote: only for a paragraph that is a quotation. The words fill the screen and the place goes dark behind them.
- "now" changes things: {"lamp": "dark"} is a new state, {"stacks": 108} a new count. The change is played while the reader reads, and stays until you change it again. Use it often.
- "light" (${either(LIGHTS)}) and "weather" (${either(WEATHERS)}) may change in a beat too.
- The night sky has a thin moon of its own. When the text speaks of another moon, give the stage "moon": "full" or "none". When the moon or the sun itself matters, make it a thing.
- A death that the text only names is a gravestone, an empty chair, a hat left behind. Somebody who lies on the floor was found dead there.
- Things that float need a place with water. Things marked "only outdoors" cannot be in a room.
- "year" is the year this stage plays in, as a number (-490 for 490 BC, your best guess when the text only says "long ago"). Leave it out when the story has no time, such as how the tides work. Things, looks and places with years beside them are refused in any other year.
- Places, with what always stands behind them:
${placeLines()}`;

const MAPS = `MAPS: places seen from above, for journeys and for things that spread. Use one when where it happened matters.
{"kind": "map", "land": "inland", "light": "night", "places": {"home": {"name": "Manchester", "where": "middle", "as": "mills"}, "bury": {"name": "Bury", "where": "north", "as": "town"}}, "beats": [...]}
- "land": ${either(LANDS)}. "where": ${either(DIRECTIONS)}, with "far": true for further out. "as": ${either(MAP_LOOKS)}. Places can be ${either(MAP_STATES)}.
- Each beat: {"p": "p7", "show": ["home", "bury"], "now": {"bury": "smoking"}}, and one of these when the text says so: "travel": {"by": "coach", "from": "home", "to": "bury"} (${either(TRAVELLERS)}); "joins": [["bury", "home"]]; "ring": {"around": "home", "text": "12 miles"}; "villages": 280.
- A journey by ship needs the land "open-sea": there every place has its own shore.
- At most ${String(L.mapPlaces)} places, each a town, a house or a point: never the land, the island or the country itself. Directions must be true.`;

/**
 * What the one who draws the sketches draws well. Of 14 sketches with a person in them that small models made, a careful reviewer called 9
 * false or unreadable, and 8 of 25 without one. A large model had 45 with people, and all were good.
 */
export type Sketches = 'of-things' | 'of-anything';

const WHEN_TO_SKETCH: Readonly<Record<Sketches, string>> = {
  'of-things':
    'Take one too for a page that turns on one thing the list has not got, seen from near: the one gap in a wall of little pictures. Never for people: whoever stands, walks or works is in a scene, and a sketch has a hand or an arm in it at most. Most stories have a sketch on two to four pages, and a story in which nothing has to be explained has none.',
  'of-anything':
    'Take one too for a page that turns on something the list has not got, seen from near: the one gap in a wall of little pictures, two men who push a shirt down a hole in the ground. Most stories have a sketch on two to six pages, and none has only sketches.',
};

const sketches = (
  of: Sketches,
): string => `SKETCHES: pictures drawn for this story alone. Take one for how a thing works: a machine cut open, a wall inside a body, the sea and the moon from the side. ${WHEN_TO_SKETCH[of]} None for how a thing works when the text does not say it.
{"kind": "sketch", "sheet": "paper", "words": "a pump, cut open from top to bottom", "thread": true, "beats": [{"p": "p5", "shows": "..."}, ...]}
- You do not draw it. Somebody who knows the text draws one picture for each beat, from your words alone. "shows" says what is to be seen when the page is read: which parts, what lies in what, what is above and what on the left, and what has moved since the picture before. Two to four plain sentences.
- The first beat names every part that is there, and how large it is beside the others. The later ones say what changed and what stayed. All beats show the same thing from the same side. The same thing on the next pages belongs in the same sketch, not in a second one.
- Think of the real thing first: what touches what, what holds what, on which side the push is, where a flow goes in and where it comes out. Say these places in "shows", or they will be drawn wrong. Four or five large parts are plenty. Leave out what the pages do not need.
- What makes it move must be seen: the hand, the flame, the wheel that drives it, or the push of air, water or a weight.
- Choose the one moment of the page that matters. When steam fills a tube and then turns to water, one beat has steam in it and the next one water.
- "sheet": ${either(SHEETS)} is what lies behind it.
- "thread": true only when these pages tell of the yellow thing itself. Never put it where the text speaks of another thing.
- Show only what the text says about how it works.`;

const WORDS_IN_PICTURES = `WORDS IN PICTURES. Almost none.
- "label": {"on": "lamp", "text": "Eilean Mòr"} puts one name or date beside one thing: what this thing is called, never how it is or why. At most ${String(L.labelLetters)} letters, and it must stand in the text. Use a label on one page of four at most. A sketch has no label: whoever draws it names its parts.
- "number": "108" is a big number in the picture. Only a number of the first paragraph of this page that makes the reader stop, written as it is written there, with its unit when it needs one: "5 seconds", "£20,000". At most three times in a story.
- "sign" letters a building, a ship or a page, with a word from the text.`;

/** The box of drawings in short, for whoever chooses the moments of a story: what there is, and what can happen to it. */
export const boxOfDrawings = (): string =>
  [
    `People: ${PERSON_LOOKS.map(plainly).join(', ')}. One or many of them, ${THINGS.person.states.map(plainly).join(', ')}. A face from the side, large. A hand, large, open, pointing, or with a small thing in it.`,
    `Things, and what can happen to them: ${THING_NAMES.filter(
      (name) => !['person', 'crowd', 'portrait', 'hand'].includes(name),
    )
      .map((name) => `${plainly(name)} (${THINGS[name].states.map(plainly).join(', ')})`)
      .join('; ')}.`,
    `Places: ${Object.keys(PLACES).map(plainly).join(', ')}; and maps, seen from above, with towns, roads and ships on them.`,
  ].join('\n');

/** Everything a model must know to write a staging. */
export const stageGuide = (of: Sketches): string =>
  [
    SCENES,
    `THE THINGS a scene can show. One with "thread" beside it can be the yellow thing.\n${thingsWhere((entry) => entry.ofBody !== true)}`,
    `Only in the place "body":\n${thingsWhere((entry) => entry.ofBody === true)}`,
    MAPS,
    sketches(of),
    WORDS_IN_PICTURES,
  ].join('\n\n');
