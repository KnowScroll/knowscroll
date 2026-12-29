import { isOfYear, yearsOf } from '@knowscroll/scroll-model/stage';
import { chance, clamp } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { PAPER, type Tones, WARM } from '../pen/tones.js';
import type { DrawThing, Look } from './look.js';
import { drawPerson } from './person/index.js';

/** Who a crowd of each kind is made of. */
const MEMBERS: Readonly<Record<string, readonly string[]>> = {
  people: ['man', 'woman', 'gentleman', 'lady', 'worker', 'man', 'woman', 'boy', 'old-man'],
  women: ['woman', 'lady', 'woman', 'old-woman', 'woman', 'girl'],
  workers: ['worker', 'worker', 'man', 'woman', 'worker'],
  soldiers: ['soldier'],
  'soldiers-1800s': ['soldier-1800s'],
  sailors: ['sailor'],
  // Far off only the first three of a list are drawn: they carry the look.
  'modern-people': ['modern-walker', 'modern-shopper', 'modern-filmer', 'modern-woman', 'modern-man', 'modern-child'],
  'ancient-people': ['ancient-elder', 'ancient-woman', 'ancient-man', 'ancient-matron', 'robed', 'ancient-child'],
  'ancient-soldiers': ['legionary', 'legionary', 'centurion', 'legionary', 'legionary', 'legionary'],
  'medieval-soldiers': ['pikeman', 'footman', 'pikeman', 'footman', 'knight'],
  'people-1700s': ['man-1700s', 'woman-1700s', 'man-1700s', 'woman-1700s', 'man-1700s', 'woman-1700s'],
  villagers: ['villager', 'villager-woman', 'villager', 'villager-woman', 'village-child', 'villager'],
  'soldiers-1900s': ['soldier-1900s'],
};

/**
 * Men of one standing, as each time dressed them: a party, a society, learned men. It is never a draw from the street, so that
 * three of them are not taken for passers-by. Each comes until the year beside him.
 */
const GENTLEMEN: readonly (readonly [until: number, who: string])[] = [
  [600, 'roman-citizen'],
  [1650, 'robed'],
  [1790, 'man-1700s'],
  [1930, 'gentleman'],
  [1970, 'man'],
  [Infinity, 'modern-man'],
];
const gentlemenOf = (year = 1850): readonly string[] => [GENTLEMEN.find(([until]) => year < until)?.[1] ?? 'gentleman'];
/** So few of them stand as a knot and confer, each half facing the other. */
const CONFERRING = 8;

/** Soldiers in ranks all face the same way. */
const FORMED: ReadonlySet<string> = new Set([
  'soldiers',
  'soldiers-1800s',
  'ancient-soldiers',
  'medieval-soldiers',
  'soldiers-1900s',
  'soldier',
  'soldier-1800s',
  'officer',
  'roman',
  'knight',
  'soldier-1700s',
  'foot-soldier',
  'soldier-1900s',
  'modern-soldier',
]);

/** From the front row back: how many stand in it, how large they are, where their feet are and how pale they are. */
const ROWS = [
  { places: 13, size: 1, foot: 0, shade: 0 },
  { places: 19, size: 0.84, foot: -10, shade: 1 },
  { places: 27, size: 0.7, foot: -19, shade: 2 },
  { places: 41, size: 0.58, foot: -27, shade: 3 },
] as const;

const SHADES = [undefined, WARM[3], '#57524A', '#847C6B'] as const;
/** How many drawings a stride and a cheer are cut into, near and far. */
const NEAR = { walk: 8, cheer: 6, kinds: 9 };
/** Far off, where nobody can tell: fewer drawings and fewer kinds of people, so that a host of a hundred stays light. */
const FAR = { walk: 4, cheer: 3, kinds: 3 };
const CHEER_PERIOD = Math.PI / 2.5;

interface Place {
  readonly x: number;
  readonly row: (typeof ROWS)[number];
  /** The lower, the sooner it is taken. */
  readonly order: number;
  readonly index: number;
}

/**
 * Every place a person may stand, in the order in which they fill: the middle of the front first, so that three people are a
 * small group and a hundred are a host. A place never moves when more arrive.
 */
const PLACES: readonly Place[] = ROWS.flatMap((row, level) =>
  Array.from({ length: row.places }, (_, column) => {
    const step = 156 / (row.places - 1);
    const index = level * 50 + column;
    const x = -78 + column * step + (chance(index) - 0.5) * step * 0.55;
    return { x, row, index, order: Math.abs(x) / 88 + level * 0.36 + chance(index + 7) * 0.22 };
  }),
).sort((a, b) => a.order - b.order);

function tonesOf(shade: number, tones: Tones): Tones {
  const ink = SHADES[shade];
  if (ink === undefined) return tones;
  // Far off, the cuts close up and nothing is bright.
  return { ink, cut: WARM[1], mid: WARM[2], paper: shade > 1 ? WARM[0] : PAPER };
}

const frameOf = (share: number, frames: number): number => Math.floor((((share % 1) + 1) % 1) * frames);

/** What one person of the crowd is doing now, rounded so that a few drawings serve everybody. */
function momentOf(look: Look, index: number, frames: typeof NEAR): Parameters<typeof drawPerson>[1] {
  const weight = (state: string): number => Math.round(look.is(state) * 4) / 4;
  const walking = weight('walking');
  const cheering = weight('cheering');
  const standing = clamp(1 - walking - cheering);
  const walkFrame = walking > 0 ? frameOf(look.travelled / 27 + chance(index + 3), frames.walk) : 0;
  const cheerFrame = cheering > 0 ? frameOf(look.time / CHEER_PERIOD + chance(index + 5), frames.cheer) : 0;
  return {
    look: '',
    is: (state) =>
      state === 'walking' ? walking : state === 'cheering' ? cheering : state === 'standing' ? standing : 0,
    time: (cheerFrame / frames.cheer) * CHEER_PERIOD,
    travelled: (walkFrame / frames.walk) * 27,
    seed: 0,
    tones: look.tones,
  };
}

/** A mix keeps those of the year the scene plays in; one that the year would leave empty stays whole. */
function membersOf({ look, year }: Look): readonly string[] {
  if (look === 'gentlemen') return gentlemenOf(year);
  // A look that is not a mixed crowd is a person's: a group of just those.
  const all = MEMBERS[look] ?? (look === '' ? MEMBERS.people! : [look]);
  if (year === undefined) return all;
  const there = all.filter((who) => isOfYear(yearsOf('person', who), year));
  return there.length > 0 ? there : all;
}

/**
 * The first to arrive are one of each, in the order of the list, so that a few of a mix are what its words say (two people are a
 * man and a woman, never by chance two of one). Those who come after them are drawn by lot.
 */
function whoIs(members: readonly string[], turn: number, index: number, kinds: number): string {
  const among = Math.min(members.length, kinds);
  return members[turn < among ? turn : Math.floor(chance(index + 11) * among)] ?? 'man';
}

/** Which way somebody looks who is not walking. */
function facing(look: Look, { x, index }: Place): 1 | -1 {
  if (FORMED.has(look.look)) return 1;
  if (look.look === 'gentlemen' && look.count <= CONFERRING) return x > 0 ? -1 : 1;
  return chance(index + 17) < 0.22 ? -1 : 1;
}

function drawMember(pen: Pen, look: Look, members: readonly string[], place: Place, turn: number, fade: number): void {
  const { x, row, index } = place;
  const detail = row.shade > 1 ? FAR : NEAR;
  const who = whoIs(members, turn, index, detail.kinds);
  const moment = momentOf(look, index, detail);
  const tones = tonesOf(row.shade, look.tones);
  const mix = `${moment.is('walking')} ${moment.is('cheering')}`;
  const key = `crowd ${who} ${tones.ink} ${mix} ${moment.time} ${moment.travelled}`;
  const turned = moment.is('walking') === 0 ? facing(look, place) : 1;
  const size = row.size * (0.93 + chance(index + 13) * 0.12);
  pen.save();
  pen.fade(fade);
  pen.translate(x, row.foot);
  pen.scale(size * turned, size);
  pen.sprite(key, { left: -26, top: -68, width: 52, height: 72 }, look.detail * size, (sheet) =>
    drawPerson(sheet, { ...moment, look: who, tones }),
  );
  pen.restore();
}

export const crowd: DrawThing = (pen, look) => {
  const count = clamp(look.count, 0, PLACES.length);
  const present = PLACES.slice(0, Math.ceil(count));
  const last = present.at(-1);
  const members = membersOf(look);
  // The far rows are drawn first, so that the near ones stand in front of them.
  for (const place of [...present].sort((a, b) => a.row.foot - b.row.foot))
    drawMember(pen, look, members, place, present.indexOf(place), place === last ? count - Math.floor(count) || 1 : 1);
};
