import { THINGS, type StateOf, type ThingName } from './things.js';

/**
 * What one sees of a thing in a state, written so that it can stand after the thing's name: "a table" and "laid for a meal, with bread
 * and a jug". A name such as `few` or `laid` says nothing to somebody who has not seen the drawing. '' means that the name says it all.
 * Where the looks of a thing show a state differently, each look has its own words.
 */
type Seen = string | Readonly<Record<string, string>>;

export const STATE_WORDS: { readonly [Name in ThingName]?: Readonly<Record<StateOf<Name>, Seen>> } = {
  person: {
    standing: 'standing',
    walking: 'walking',
    running: 'running',
    pointing: 'pointing ahead with one arm stretched out',
    waving: 'waving a raised hand',
    cheering: 'cheering with both arms in the air',
    sitting: 'sitting on a stool',
    kneeling: 'kneeling on one knee',
    lying: 'lying flat on the ground',
    asleep: 'asleep under a blanket, head on a pillow',
    hammering: 'hammering on an anvil',
    writing: 'sitting at a small desk, writing with a quill',
    reading: 'reading a book held in both hands',
    carrying: 'bent under a big sack',
    bringing: 'holding a box with papers on it',
    climbing: 'climbing a ladder',
    'looking-up': 'looking up, a hand shading the eyes',
    bowing: 'bowing low',
    falling: 'falling backwards with arms flung out',
  },
  crowd: { standing: 'standing', walking: 'walking', cheering: 'cheering with raised arms' },
  portrait: {
    calm: '',
    asleep: 'with closed eyes',
    shouting: 'shouting with an open mouth',
    'looking-down': 'with the head bent down',
  },
  hand: {
    open: 'held up open, fingers spread',
    holding: 'holding a coin between finger and thumb',
    pointing: 'pointing with one finger',
    shaking: 'clasping another hand in a handshake',
  },
  board: {
    listening: 'with papers before them, sitting upright',
    writing: 'bent over their papers, writing',
    refusing: 'with arms crossed and heads turned away, one holding up a hand',
    agreeing: 'each raising one hand high',
  },
  screen: {
    off: 'that is dark',
    on: 'showing a web page with a picture and lines of text',
    empty: 'showing a grid of small squares, all of them empty',
    few: 'showing a grid of empty squares, only a few at the bottom filled',
    half: 'showing a grid of squares, the lower half filled',
    full: 'showing a grid with every square filled',
    chart: 'showing a line that climbs',
    broken: 'showing a torn picture and a cross',
  },
  computer: { off: 'with a dark screen', on: 'with its screen lit' },
  clock: {
    running: 'ticking, with small marks of sound beside it',
    stopped: 'standing still',
    broken: 'with a crack across its glass',
  },
  paper: {
    blank: {
      page: 'with nothing written on it',
      ticket: 'with nothing filled in',
      chart: 'showing two bare axes',
      newspaper: 'with a title and nothing printed under it',
      map: 'folded, with nothing drawn on it',
    },
    written: {
      page: 'covered in writing, with a seal',
      ticket: 'with writing and a row of bars on it',
      chart: 'showing bars and an arrow that climbs',
      newspaper: 'printed in columns, with a picture',
      map: 'with rivers, a dotted way and a cross on it',
    },
    torn: 'torn in two down the middle',
  },
  book: { closed: 'lying closed', open: 'lying open' },
  table: { bare: 'with nothing on it', laid: 'laid for a meal, with bread and a jug' },
  boat: {
    afloat: 'afloat',
    sinking: 'sinking, half under water',
    burning: 'on fire, with flames and black smoke',
    wrecked: 'broken apart in the water',
  },
  coach: { loaded: 'with a strongbox on its roof', empty: 'with nothing on its roof' },
  house: {
    dark: 'with dark windows',
    lit: 'with lit windows',
    treasure: 'with a strongbox in one large lit window',
  },
  bank: { shut: 'with its round vault door shut', 'vault-open': 'with its vault open on chests and coins' },
  mill: { working: 'with lit windows and a smoking chimney', idle: 'with dark windows and no smoke' },
  lift: {
    down: 'at the bottom of its shaft',
    up: 'at the top of its shaft',
    falling: 'dropping down its shaft, the cable snapped',
  },
  'water-jet': {
    quiet: {
      geyser: 'with only a wisp of steam above it',
      fountain: 'with no water rising from its bowl',
      'burst-pipe': 'with no water coming from the break',
    },
    spouting: 'shooting up a tall column of water',
    steaming: 'under a tall cloud of steam',
  },
  rope: {
    coiled: 'coiled on the ground',
    taut: 'stretched between two posts',
    broken: 'parted between two posts, both ends hanging',
    hanging: 'hanging from above with a hook at its end',
    fraying: 'hanging from above, its strands coming apart',
    cut: 'cut through, its hook lying on the ground',
  },
  coins: { stacked: 'stacked in piles', spilled: 'lying scattered on the ground' },
  jar: {
    full: { plain: 'full of liquid', heart: 'filled with liquid', beans: 'full to the top' },
    empty: 'empty, its lid off',
  },
  bottle: { full: 'full of liquid', empty: 'that is empty', broken: 'broken into pieces' },
  blood: { flowing: 'streaming along', still: 'lying still' },
  germ: { alive: 'whole', dead: 'grey and falling apart' },
};

/** The words for a thing in this state and look, or undefined when the name of the state has to serve. */
export function stateWords(name: ThingName, state: string, look: string | undefined): string | undefined {
  const states: Readonly<Record<string, Seen>> | undefined = STATE_WORDS[name];
  const seen = states?.[state];
  if (typeof seen !== 'object') return seen;
  return seen[look ?? THINGS[name].looks?.[0] ?? ''];
}
