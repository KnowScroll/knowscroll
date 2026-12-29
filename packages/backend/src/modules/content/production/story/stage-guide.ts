import {
  DIRECTIONS,
  LANDS,
  LIGHTS,
  MAP_LOOKS,
  MAP_STATES,
  PIECES,
  PLACES,
  SHEETS,
  STAGE_LIMITS,
  THINGS,
  TONES,
  TRAVELLERS,
  WEATHERS,
  type PieceEntry,
  type PlaceEntry,
  type ThingEntry,
} from '@knowscroll/scroll-model/stage';

/** The stage language as text for a model. The lists come from the language itself, so the guide cannot promise what the checker refuses. */

const either = (choices: readonly string[]): string => choices.join(' | ');

function thingLine(name: string, entry: ThingEntry): string {
  const told = [
    `state: ${either(entry.states)}`,
    ...(entry.looks === undefined ? [] : [`look: ${either(entry.looks)}`]),
    ...(entry.count === undefined ? [] : [`count: ${entry.count.join(' to ')}`]),
    ...(entry.lettering === undefined ? [] : [`sign: up to ${String(entry.lettering)} letters`]),
    ...(entry.parts === undefined ? [] : [`parts: ${Object.keys(entry.parts).join(', ')}`]),
    ...(entry.canBeThread === true ? ['can be the thread'] : []),
    ...(entry.outside === true ? ['only outdoors'] : []),
  ];
  const words = entry.note === undefined ? entry.words : `${entry.words} (${entry.note})`;
  return `- ${name}: ${words}. ${told.join('; ')}`;
}

const thingsWhere = (wanted: (entry: ThingEntry) => boolean): string =>
  Object.entries(THINGS)
    .filter(([, entry]) => wanted(entry))
    .map(([name, entry]) => thingLine(name, entry))
    .join('\n');

const placeLines = (): string =>
  Object.entries(PLACES)
    .map(([name, entry]: readonly [string, PlaceEntry]) => `${name} (${entry.setting})`)
    .join(', ');

const L = STAGE_LIMITS;

const SCENES = `SCENES: people and things in a place.
{"kind": "scene", "place": "road", "light": "dusk", "weather": "clear", "things": {"money": {"is": "coach", "state": "loaded"}, "riders": {"is": "rider", "look": "robber"}}, "beats": [...]}
- "things" names everything the stage uses, once, with the state it starts in. The key is your own short word for it. At most ${String(L.thingsPerStage)}.
- Each beat: {"p": "p2", "shot": "approach", "main": "money", "from": "riders", "now": {"riders": "running"}}
- The shot decides where things stand. You never give a position or a size.
  alone (main): one thing, large.
  meet (left, right): two things face each other.
  approach (main, from): "from" comes up behind "main": it follows, chases, arrives.
  beside (main, small): someone or something small beside something huge.
  wide (things: 2 to 5): the place with all of them in it, at their true sizes. Everything in it is small, so it is for arriving somewhere, not for showing what happens: at most one paragraph in four, and best with two or three things.
  line-up (things: 2 to 6): a row, read from left to right.
  many (main): a great number of one thing. Give the number in "now". Only for things with a count.
  close (main, part): a detail. The picture moves close to one part.
  in-hand (main): a small thing in an open hand.
  share (part, when, then): some of a hundred people inside the light: {"shot": "share", "part": 17, "when": "1801", "then": {"part": 54, "when": "1891"}}. Only for a percentage in the text. "inside": "town" puts them inside a town wall.
  quote: only for a paragraph that is a quotation. The words fill the screen and the place goes dark behind them.
  hold: the picture stays as it is. At most ${String(L.holdsInARow)} in a row, and best never.
- "now" changes things: {"lamp": "dark"} is a new state, {"stacks": 108} a new count. The change is played while the reader reads, and stays until you change it again. This is where the story happens: use it often.
- "light" (${either(LIGHTS)}) and "weather" (${either(WEATHERS)}) may change in a beat too.
- The night sky has a thin moon of its own. When the text speaks of another moon, give the stage "moon": "full" or "none". When the moon or the sun itself matters, make it a thing.
- Places: ${placeLines()}. Things that float need a place with water. Things marked "only outdoors" cannot be in a room.
- Everything has to fit the year of the story. No white coat before 1880, no iron warship or electric lamp in the eighteenth century, no screen before there were any. When the right kind is not in the list, take a plain one.`;

const MAPS = `MAPS: places seen from above, for journeys and for things that spread. Use one when where it happened matters.
{"kind": "map", "land": "inland", "light": "night", "places": {"home": {"name": "Manchester", "where": "middle", "as": "mills"}, "bury": {"name": "Bury", "where": "north", "as": "town"}}, "beats": [...]}
- "land": ${either(LANDS)}. "where": ${either(DIRECTIONS)}, with "far": true for further out. "as": ${either(MAP_LOOKS)}. Places can be ${either(MAP_STATES)}.
- Each beat: {"p": "p7", "show": ["home", "bury"], "now": {"bury": "smoking"}}, and one of these when the text says so: "travel": {"by": "ship", "from": "home", "to": "bury"} (${either(TRAVELLERS)}); "joins": [["bury", "home"]]; "ring": {"around": "home", "text": "12 miles"}; "villages": 280.
- At most ${String(L.mapPlaces)} places. Directions must be true.`;

const pieceLines = (): string =>
  Object.entries(PIECES)
    .map(([name, entry]: readonly [string, PieceEntry]) => {
      const shape = entry.ratio === undefined ? 'any shape' : `${String(entry.ratio)} times as wide as high`;
      const words = entry.note === undefined ? entry.words : `${entry.words} (${entry.note})`;
      return `- ${name}: ${words}. ${shape}${entry.states.length > 1 ? `; state: ${either(entry.states)}` : ''}`;
    })
    .join('\n');

const BENCHES = `BENCHES: one object, cut open, whose parts move. For how a machine, a body or a piece of nature does one thing. Use it for the two to six paragraphs that tell what happens inside, never for a whole story. If the text does not say how it works, use no bench.
{"kind": "bench", "sheet": "paper", "words": "a pump, cut open", "parts": [{"id": "barrel", "is": "tube", "at": [50, 55], "size": [40, 70]}, ...], "beats": [...]}
- "sheet": ${either(SHEETS)} is what lies behind it.
- You build the object from ready pieces on a square sheet: 0 to 100 from left to right, 0 to 100 from top to bottom. "at" is the middle of the piece, "size" is the width and height of the box it fills. "turn": degrees, clockwise. The object is as high as it is wide: what works together lies one above the other or one inside the other. A long row of small parts cannot be read on a phone.
- Think of the real thing first: what lies in what, what touches what, what is above. Then work out the numbers. A piece in the middle at [50, 60] with size [40, 50] reaches from 30 to 70 and from 35 to 85. What goes inside a tube is 10 narrower than the tube.
- The first part lies at the back, the last in front: first the ground or the tube, then what is inside it. 2 to ${String(L.benchParts)} parts. Better four large parts than ten small ones.
- The picture shows all parts that are there as large as it can. So a part that comes later starts with "hidden": true and gets a show: until then the others stand larger. Cloth, skin, ground and a tunnel run out of the picture at both ends: give them a length of 100.
- What the paragraph names must be seen: a needle is not hidden behind its thread, and the thread runs beside it, through its eye.
- For a thread, a wire, a rope, or a shape no piece has, draw the part yourself with "strokes" instead of "is", "at" and "size": {"draw": "line", "points": [[x,y],...], "width": 2} can bend later, always with the same number of points; {"draw": "shape", "points": [...], "tone": "ink"} has straight edges; {"draw": "smooth", "points": [...]} round edges; {"draw": "circle", "at": [x,y], "r": 8}; {"draw": "ring", "at": [x,y], "r": 20, "width": 4}; {"draw": "bar", "from": [x,y], "to": [x,y], "width": 6}; {"draw": "cut", "from": [x,y], "to": [x,y]} is a thin pale line in black. Tones: ${either(TONES)}; "thread" only for the thread of the story. Never draw what a piece can show.
- Each beat: {"p": "p5", "moves": [{"do": "slide", "part": "plunger", "right": 0, "down": 24}, {"do": "become", "part": "flap", "state": "open"}]}. Every beat moves what this paragraph tells. Moves: slide (right, down: how far from where you put it); turn (degrees from how you put it); grow (size: the new box: water rises, a spring is pressed); become (state); bend (points: a new course for a line or a shape you drew); show; hide. A move says where the part ends up, so going back is slide 0, 0. A part with "hidden": true waits for a show.
- A paragraph has one picture: the state its moves end in. The reader looks at it for as long as the paragraph takes. So choose the moment that matters: when steam fills the tube and then turns to water, let this beat end with steam and drops in the tube, and the next one with the water. Nothing is shown and hidden in one beat.
- What makes it move must be seen: the hand, the flame, the wheel that drives it, or a push where air or a weight presses.
- What is joined moves together: when the piston goes down, its rod goes down by the same way in the same beat. A piece that hangs loose in the air is wrong.
- A part that moves must have room to move, and must not pass through something solid. It may wait outside the sheet and slide in.
- "close": "flap" in a beat brings the picture nearer to one part of this bench.
- Show only what the text says about how it works. A bench that shows it wrong is worse than none.
The pieces:
${pieceLines()}`;

const WORDS_IN_PICTURES = `WORDS IN PICTURES. Almost none.
- "label": {"on": "lamp", "text": "Eilean Mòr"} puts one name or date beside one thing: what this thing is called, never how it is ("EMPTY GRID" beside a full grid is a lie). At most ${String(L.labelLetters)} letters, and it must stand in the text. Never an explanation or an idea. Use a label in one paragraph of four at most. On a bench every beat may name the one part its paragraph is about, with the word of the paragraph ("cylinder", "calcium"): a stranger does not know what a cut-open thing is.
- "number": "108" is a big number in the picture. Only a number of this paragraph that makes the reader stop, written as the paragraph writes it, with its unit when it needs one: "5 seconds", "£20,000". At most three times in a story.
- "sign" letters a building, a ship or a page, with a word from the text.`;

/** Everything a model must know to write a staging. */
export const stageGuide = (): string =>
  [
    SCENES,
    `THE THINGS a scene can show\n${thingsWhere((entry) => entry.ofBody !== true)}`,
    `Only in the place "body":\n${thingsWhere((entry) => entry.ofBody === true)}`,
    MAPS,
    BENCHES,
    WORDS_IN_PICTURES,
  ].join('\n\n');
