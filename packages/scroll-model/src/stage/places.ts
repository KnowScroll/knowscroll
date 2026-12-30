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
  /** Of what time the backdrop is, when it is not of any. */
  readonly years?: Years;
}

export const PLACES = {
  road: { setting: 'outdoors', words: 'on an open road' },
  field: {
    setting: 'outdoors',
    words: 'in the fields',
    years: { from: 800 },
  },
  street: { setting: 'outdoors', words: 'in a street', years: { from: 1650 } },
  'mill-town': {
    setting: 'outdoors',
    words: 'in a town of mills',
    years: { from: 1770, to: 1970 },
  },
  square: { setting: 'outdoors', words: 'on a wide square', years: { from: -100 } },
  forest: { setting: 'outdoors', words: 'in a forest' },
  mountains: { setting: 'outdoors', words: 'in the mountains' },
  desert: { setting: 'outdoors', words: 'in a desert' },
  ice: { setting: 'outdoors', words: 'on the ice' },
  cliff: { setting: 'outdoors', words: 'on a cliff above the sea' },
  beach: { setting: 'outdoors', words: 'on a beach' },
  harbour: {
    setting: 'water',
    words: 'in a harbour',
    years: { from: 1400, to: 1940 },
  },
  sea: { setting: 'water', words: 'at sea' },
  river: { setting: 'water', words: 'on a river' },
  room: { setting: 'indoors', words: 'in a room', years: { from: 1600 } },
  bedroom: { setting: 'indoors', words: 'in a bedroom' },
  study: { setting: 'indoors', words: 'in a room full of books' },
  workshop: { setting: 'indoors', words: 'in a workshop' },
  laboratory: {
    setting: 'indoors',
    words: 'in a laboratory',
    years: { from: 1750 },
  },
  hall: {
    setting: 'indoors',
    words: 'in a great hall',
  },
  factory: {
    setting: 'indoors',
    words: 'inside a factory',
    years: { from: 1770 },
  },
  'old-office': {
    setting: 'indoors',
    words: 'in an old office',
    years: { from: 1650, to: 1960 },
  },
  office: { setting: 'indoors', words: 'in an office of today', years: { from: 1950 } },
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
