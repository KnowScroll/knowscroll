/**
 * What the stage can show. An entry says how a thing behaves on a stage, never what it looks like: the drawing is in
 * `@knowscroll/scroll-stage`, under the same name. The writer model reads these entries, the checker refuses what they do not
 * allow, the layout uses the sizes, and the description for screen readers uses the words.
 */

/** Where a thing stands when nothing else holds it. */
export type Rest =
  /** On the ground line. */
  | 'ground'
  /** Afloat when the place has water, else on the ground. */
  | 'water'
  /** Small enough to need something under it: a table indoors, an open hand outdoors. */
  | 'table'
  /** In the air or the sky. */
  | 'air';

export interface ThingEntry {
  /** Width and height in stage units at its natural size. A standing grown-up is 46 high; all other things are true to that where the eye would mind. */
  readonly size: readonly [width: number, height: number];
  readonly rest: Rest;
  /**
   * The share of that size it gets in a picture with others. Furniture is drawn large, to be seen alone, and beside people it must not
   * stand as high as they do. Things that rest on a table have a share of their own (`layout/kind.ts`).
   */
  readonly inCompany?: number;
  /** The states it can be in. The first is the one it starts in. Every change between two states is animated by the drawing. */
  readonly states: readonly [string, ...string[]];
  /** The states in which it takes more room to the side than its size says, with that room: somebody who lies down. */
  readonly wideWhen?: Readonly<Record<string, number>>;
  /** Kinds of this thing. The first is used when the writer names none. */
  readonly looks?: readonly [string, ...string[]];
  /** How many of it one drawing can hold. */
  readonly count?: readonly [least: number, most: number];
  /** How many there are when the writer gives no number. Without this it is the least that the drawing holds. */
  readonly usually?: number;
  /** A few of it take less than its whole width: this much, and so much more for each. */
  readonly few?: readonly [room: number, each: number];
  /** It has a sign, a plate or a page that can carry a word of at most this many letters. */
  readonly lettering?: number;
  /** It has something that can be the one yellow thing of the story: a light, metal, a flag, a page. */
  readonly canBeThread?: true;
  /** It faces a way and moves by itself: it walks, rolls, sails or flies across the picture. */
  readonly travels?: true;
  /** It looks to the right without going anywhere, so it may be turned round to face something. */
  readonly faces?: true;
  /** It is too large, or too much a part of the open air, to stand in a room. */
  readonly outside?: true;
  /** It is a part of a living body: only such things are shown in the place `body`. */
  readonly ofBody?: true;
  /** Named places on it that a `close` shot can look at, as fractions of its width (from its left) and height (from its foot). */
  readonly parts?: Readonly<Record<string, readonly [across: number, up: number]>>;
  /** For the description: "a coach and horses". */
  readonly words: string;
  /** What the writer model should know, when the name does not say it. */
  readonly note?: string;
}

export type Catalogue = Readonly<Record<string, ThingEntry>>;

/** What one sees of a thing in one of its states: the same in every look, or each look's own words. */
export type Seen = string | Readonly<Record<string, string>>;

/** Words for every state of every thing of one part of the catalogue, so that the types refuse a thing that has none. */
export type StateWordsOf<Part extends Catalogue> = {
  readonly [Name in keyof Part]: Readonly<Record<Part[Name]['states'][number], Seen>>;
};
