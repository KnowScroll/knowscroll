/**
 * The colour a person keeps everywhere in Talk (D-502; Round 4 board "Tokens"). It is worked out from their public id
 * and never stored, so it says nothing about them. Two people in a big group can share one: the name beside it tells
 * them apart. You are not in the list: you are always yellow, with a cobalt bubble. AI residents keep their Rooms v6
 * colour (`RESIDENT_COLOURS` in the contracts).
 */
import { universe } from './universe';

export type PersonColourName = 'coral' | 'rose' | 'mint' | 'lime' | 'sky' | 'teal' | 'clay' | 'steel';

export interface PersonColour {
  readonly name: PersonColourName;
  /** Their face, with an ink letter on it; also their mention chip. */
  readonly face: string;
  /** Their name above a bubble, on the dark sky. */
  readonly nameOnDark: string;
  /** Their name above a bubble, on the Daylight sky. */
  readonly nameOnLight: string;
  /** Their bubble in a group, in Daylight. Its words are ink. */
  readonly bubbleOnLight: string;
}

const colour = (
  name: PersonColourName,
  face: string,
  nameOnDark: string,
  nameOnLight: string,
  bubbleOnLight: string,
): PersonColour => ({ name, face, nameOnDark, nameOnLight, bubbleOnLight });

export const personColours = {
  coral: colour('coral', '#FF7A5C', '#FF9478', '#9C3118', '#FFD9CC'),
  rose: colour('rose', '#FF7EB0', '#FF9CC2', '#A12256', '#FFD7E7'),
  mint: colour('mint', '#3DDC97', '#5DE6AA', '#05613E', '#C6F3DF'),
  lime: colour('lime', '#A9DE4E', '#B8E76A', '#416000', '#E2F5C2'),
  sky: colour('sky', '#5BC0F8', '#7DCEFA', '#075887', '#CDEBFF'),
  teal: colour('teal', '#1FC2C2', '#3FD4D0', '#056060', '#C4F0EE'),
  clay: colour('clay', '#D9925E', '#E3A878', '#824418', '#F6DCC6'),
  steel: colour('steel', '#9DB2C6', '#AFC2D4', '#3D5872', '#DCE5EE'),
} as const satisfies Record<PersonColourName, PersonColour>;

const inOrder: readonly PersonColour[] = Object.values(personColours);

/** You, wherever you are shown. */
export const youColour = { face: universe.focus, bubble: universe.cobalt } as const;

/** FNV-1a over the whole id, so ids that differ in one letter land far apart and an id need not be a UUID. */
function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (const letter of text) hash = Math.imul(hash ^ (letter.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return hash;
}

/** The colour of the person with this public id: the same one on every screen and every device. */
export function personColourOf(personId: string): PersonColour {
  return inOrder[hashOf(personId) % inOrder.length] ?? personColours.coral;
}

/** Who a mention names. A resident brings the colour it wears. */
export type MentionedOne =
  | { readonly kind: 'you' }
  | { readonly kind: 'person'; readonly personId: string }
  | { readonly kind: 'resident'; readonly colour: string };

export interface MentionChip {
  readonly fill: string;
  readonly text: string;
  readonly edge: string | null;
}

const residentTint = 0.18;

/** `colour` laid over paper at `share`, as one opaque colour, so what it looks like and what is read are the same. */
function tintOnPaper(colour: string, share: number): string {
  const part = (hex: string, offset: number) => Number.parseInt(hex.slice(offset, offset + 2), 16);
  const mixed = [1, 3, 5].map((offset) =>
    Math.round(part(colour, offset) * share + part(universe.paper, offset) * (1 - share)),
  );
  return `#${mixed
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

/**
 * How a mention is drawn inside a message. Solid yellow is only ever you, even in a room whose resident is yellow: a
 * resident is a pale tint with an edge in its colour. Inside your own cobalt bubble the tint is left out and the chip is
 * plain paper, so a pale blue one doesn't look like part of the bubble.
 */
export function mentionChipOf(who: MentionedOne, onOwnBubble: boolean): MentionChip {
  if (who.kind === 'you') return { fill: youColour.face, text: universe.ink, edge: null };
  if (who.kind === 'person') return { fill: personColourOf(who.personId).face, text: universe.ink, edge: null };
  const fill = onOwnBubble ? universe.paper : tintOnPaper(who.colour, residentTint);
  return { fill, text: universe.ink, edge: who.colour };
}
