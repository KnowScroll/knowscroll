import type { Years } from './catalogue/years.js';

/** Where a scene can happen. A place is a backdrop the drawing package paints; it carries no story of its own. */
export type Setting =
  /** Open air on solid ground. */
  | 'outdoors'
  /** Open air on or beside water: things that float have something to float on. */
  | 'water'
  /** Four walls, a floor and a table for small things. */
  | 'indoors'
  /** No ground: things hang in the middle of the picture. */
  | 'floating';

export interface PlaceEntry {
  readonly setting: Setting;
  readonly words: string;
  /** What always stands in the backdrop, for the writer model: a harbour with a town behind it is no lonely landing place. */
  readonly behind?: string;
  /** Of what time the backdrop is, when it is not of any. */
  readonly years?: Years;
}

export const PLACES = {
  road: { setting: 'outdoors', words: 'on an open road', behind: 'empty hills' },
  field: {
    setting: 'outdoors',
    words: 'in the fields',
    behind: 'a village with a church, far off',
    years: { from: 800 },
  },
  street: { setting: 'outdoors', words: 'in a street', behind: 'rows of brick houses', years: { from: 1650 } },
  'mill-town': {
    setting: 'outdoors',
    words: 'in a town of mills',
    behind: 'mills and smoking chimneys',
    years: { from: 1770, to: 1970 },
  },
  square: { setting: 'outdoors', words: 'on a wide square', behind: 'arcades and a dome', years: { from: -100 } },
  forest: { setting: 'outdoors', words: 'in a forest' },
  mountains: { setting: 'outdoors', words: 'in the mountains' },
  desert: { setting: 'outdoors', words: 'in a desert', behind: 'dunes and flat-topped rocks' },
  ice: { setting: 'outdoors', words: 'on the ice' },
  cliff: { setting: 'outdoors', words: 'on a cliff above the sea', behind: 'open sea, no houses' },
  beach: { setting: 'outdoors', words: 'on a beach', behind: 'open sea, no houses' },
  harbour: {
    setting: 'water',
    words: 'in a harbour',
    behind: 'a whole town of gabled houses and the masts of tall ships',
    years: { from: 1400, to: 1940 },
  },
  sea: { setting: 'water', words: 'at sea', behind: 'nothing but water' },
  river: { setting: 'water', words: 'on a river', behind: 'trees on the far side' },
  room: { setting: 'indoors', words: 'in a room', behind: 'a window, a picture on the wall', years: { from: 1600 } },
  bedroom: { setting: 'indoors', words: 'in a bedroom' },
  study: { setting: 'indoors', words: 'in a room full of books' },
  workshop: { setting: 'indoors', words: 'in a workshop', behind: 'hand tools and a wheel' },
  laboratory: {
    setting: 'indoors',
    words: 'in a laboratory',
    behind: 'flasks and a blackboard',
    years: { from: 1750 },
  },
  hall: {
    setting: 'indoors',
    words: 'in a great hall',
    behind:
      'columns and tall windows: a palace, a parliament, a court or a ball in Europe or America, and nowhere else',
  },
  factory: {
    setting: 'indoors',
    words: 'inside a factory',
    behind: 'belts and wheels under an iron roof',
    years: { from: 1770 },
  },
  'old-office': {
    setting: 'indoors',
    words: 'in an old office',
    behind: 'pigeonholes full of papers, and ledgers: a clerk, a lawyer, a patent office, a bank',
    years: { from: 1650, to: 1960 },
  },
  office: { setting: 'indoors', words: 'in an office of today', behind: 'office towers', years: { from: 1950 } },
  sky: { setting: 'floating', words: 'high in the sky' },
  space: { setting: 'floating', words: 'in space' },
  underwater: { setting: 'floating', words: 'under water' },
  body: { setting: 'floating', words: 'inside a body' },
} as const satisfies Readonly<Record<string, PlaceEntry>>;

export type PlaceName = keyof typeof PLACES;
export const PLACE_NAMES = Object.keys(PLACES) as [PlaceName, ...PlaceName[]];
export const settingOf = (place: PlaceName): Setting => PLACES[place].setting;

export const LIGHTS = ['dawn', 'day', 'dusk', 'night'] as const;
export type Light = (typeof LIGHTS)[number];
/** What hangs in the sky at night when the story has no moon of its own. */
export const MOONS = ['crescent', 'full', 'none'] as const;
export type Moon = (typeof MOONS)[number];
export const WEATHERS = ['clear', 'rain', 'storm', 'snow', 'fog', 'smoke'] as const;
export type Weather = (typeof WEATHERS)[number];

/** The directions a map uses instead of coordinates. */
export const DIRECTIONS = [
  'middle',
  'north',
  'north-east',
  'east',
  'south-east',
  'south',
  'south-west',
  'west',
  'north-west',
] as const;
export type Direction = (typeof DIRECTIONS)[number];
