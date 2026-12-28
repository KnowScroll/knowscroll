import { THINGS, type Rest, type ThingName } from '../catalogue/index.js';
import { boundsOf, type Drawing } from '../drawing.js';
import type { SceneStage, Thing } from '../language.js';

/** What the layout has to know about a thing, whether it is from the library or was drawn for one story. */
export interface Kind {
  readonly draw:
    { readonly kind: 'library'; readonly name: ThingName } | { readonly kind: 'drawn'; readonly drawing: Drawing };
  readonly width: number;
  readonly height: number;
  /** The share of its size it gets beside others. */
  readonly inCompany: number;
  readonly rest: Rest;
  readonly travels: boolean;
  /** It may be turned round. A thing with a word on it may not: the word would be mirrored. */
  readonly turns: boolean;
  readonly states: readonly string[];
  readonly look: string;
  readonly sign: string;
  readonly count: number;
  /** Its drawing holds any count by itself; everything else is copied. */
  readonly holdsMany: boolean;
  readonly parts: Readonly<Record<string, readonly [number, number]>>;
}

const DRAWN_STATES = [''] as const;
/** Beside people a cup is drawn at this share of its own size: still larger than life, or nobody would see it. */
const SMALL_IN_COMPANY = 0.42;
const companyOf = (rest: Rest): number => (rest === 'table' ? SMALL_IN_COMPANY : 1);

export function kindOf(thing: Thing, drawings: readonly Drawing[]): Kind {
  if ('drawn' in thing) {
    const drawing = drawings.find((candidate) => candidate.id === thing.drawn);
    if (drawing === undefined) throw new Error(`no drawing ${thing.drawn}`);
    const bounds = boundsOf(drawing.strokes);
    const width = (drawing.height * (bounds.right - bounds.left)) / Math.max(1, bounds.bottom - bounds.top);
    return {
      draw: { kind: 'drawn', drawing },
      width,
      height: drawing.height,
      inCompany: companyOf(drawing.rest),
      rest: drawing.rest,
      travels: false,
      turns: false,
      states: DRAWN_STATES,
      look: '',
      sign: '',
      count: 1,
      holdsMany: false,
      parts: {},
    };
  }
  const entry = THINGS[thing.is];
  const sign = thing.sign ?? '';
  return {
    draw: { kind: 'library', name: thing.is },
    width: entry.size[0],
    height: entry.size[1],
    inCompany: entry.inCompany ?? companyOf(entry.rest),
    rest: entry.rest,
    travels: entry.travels === true,
    turns: (entry.travels === true || entry.faces === true) && sign === '',
    states: entry.states,
    look: thing.look ?? entry.looks?.[0] ?? '',
    sign,
    count: thing.count ?? entry.count?.[0] ?? 1,
    holdsMany: entry.count !== undefined,
    parts: entry.parts ?? {},
  };
}

export type Kinds = ReadonlyMap<string, Kind>;
export const kindsOf = (stage: SceneStage, drawings: readonly Drawing[]): Kinds =>
  new Map(Object.entries(stage.things).map(([id, thing]) => [id, kindOf(thing, drawings)]));

const MOVING_STATES: ReadonlySet<string> = new Set([
  'walking',
  'running',
  'moving',
  'driving',
  'rolling',
  'flying',
  'swimming',
]);
const WRECKED_STATES: ReadonlySet<string> = new Set(['sinking', 'wrecked', 'burning']);

/** A thing with a moving state moves in that state. A coach or a boat has none: it moves when the shot is about its journey. */
export function isMoving(kind: Kind, state: string, onJourney: boolean): boolean {
  if (!kind.travels || WRECKED_STATES.has(state)) return false;
  return kind.states.some((candidate) => MOVING_STATES.has(candidate)) ? MOVING_STATES.has(state) : onJourney;
}
