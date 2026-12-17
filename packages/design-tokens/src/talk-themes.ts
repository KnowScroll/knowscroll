/**
 * The Talk themes (T3 kit, D-145; Daylight, D-503). Each gives the roles of Talk's pieces a value, from the New Universe
 * palette (`universe.ts`) and the person colours. Talk is dark by default; Daylight, its light form, is a second set of the
 * same roles, so switching is a change of name and never of component code.
 */
import { personColourOf } from './person-colours';
import { universe } from './universe';

export type TalkThemeName = 'sky' | 'daylight';

/** The roles of one Talk theme. Both themes define every role, so a screen never asks which theme it is in. */
export interface TalkTheme {
  readonly name: TalkThemeName;
  /**
   * Behind everything, from the top of the window to the bottom: one black in the dark, a morning sky in Daylight. Only
   * `TalkGround` paints it, and `HeaderBand` fades to the first. The first is the hardest to read on, so a contrast is judged against that one.
   */
  readonly ground: readonly [top: string, middle: string, bottom: string];
  /** Text on the ground: titles, the last words of an unread chat. */
  readonly text: string;
  /** Secondary text on the ground: previews and sub-lines. */
  readonly textQuiet: string;
  /** The quietest text on the ground: the time under a run, Sent and Seen, a section's label. */
  readonly textFaint: string;
  /** "New since you were here". */
  readonly newSince: string;
  /** "Didn't send", on the ground. The menu has its own, for paper. */
  readonly danger: string;
  /** The hairline between rows on the ground. */
  readonly line: string;
  /** A world nobody has painted: a part of a series that a list knows only by its number. */
  readonly world: string;
  /** Behind the row that is open or pressed. */
  readonly selected: string;
  /**
   * One group of Talk's list: nothing at all on the sky, one white card in Daylight. `inset` is the room inside the card,
   * `out` how far it goes past the column on both sides. `selected` is behind the open row, `lifted` behind a row that passes the others.
   */
  readonly group: {
    readonly fill: string;
    readonly shadow: string;
    readonly inset: number;
    readonly out: number;
    readonly selected: string;
    readonly lifted: string;
  };
  /** Another person's bubble, and the text on it. */
  readonly bubbleOther: {
    readonly fill: string;
    readonly text: string;
    readonly shadow: string;
    readonly edge: string;
  };
  /** A friend's bubble where more than one friend talks: their own colour in Daylight, paper in the dark. */
  readonly groupBubble: (personId: string) => string;
  /** A friend's name above their bubbles, in their colour. */
  readonly nameOf: (personId: string) => string;
  /** Your own bubble, and the text on it. */
  readonly bubbleOwn: { readonly fill: string; readonly text: string; readonly shadow: string; readonly edge: string };
  /** The quote strip inside a bubble: its bar, its ground and its text, by whose bubble it is in. */
  readonly quoteOnOther: { readonly bar: string; readonly fill: string; readonly text: string };
  readonly quoteOnOwn: { readonly bar: string; readonly fill: string; readonly text: string };
  /** Date capsules and other quiet chips on the ground. */
  readonly capsule: { readonly fill: string; readonly edge: string; readonly text: string };
  /** The header, the message bar and the navigation: dark glass on the sky, white glass in Daylight. */
  readonly bar: { readonly fill: string; readonly edge: string; readonly text: string };
  /** The panel beside a chat on a desktop. */
  readonly panel: string;
  /** Under a paper card in the chat, such as a shared Reel or Scroll. */
  readonly card: { readonly shadow: string };
  /** The text field, and Send. */
  readonly input: { readonly fill: string; readonly text: string; readonly placeholder: string; readonly edge: string };
  readonly send: { readonly fill: string; readonly glyph: string; readonly shadow: string };
  /** Reaction pills and the long-press menu sit on paper in both themes (T3 kit). */
  readonly pill: {
    readonly fill: string;
    readonly text: string;
    readonly mine: string;
    readonly edge: string;
    readonly shadow: string;
  };
  readonly menu: {
    readonly fill: string;
    readonly text: string;
    /** The line under an action. */
    readonly quiet: string;
    readonly rule: string;
    readonly danger: string;
    readonly shadow: string;
  };
  /** Behind a message of a room that names the reader: a soft yellow over the whole width of the chat. */
  readonly mentionBand: string;
  /** Dims the chat while the long-press menu is open. */
  readonly dim: string;
  /** The focus ring of a text field, and what is selected. */
  readonly focus: string;
  /** The focus ring that shows on this ground: the tone of `useFocusRing`. */
  readonly focusTone: 'onDark' | 'onLight';
  /** What this ground is to a control that stands on it: the `surface` of `Button` and `IconButton`. */
  readonly surface: 'dark' | 'light';
}

/** Cobalt's own shade, under a cobalt thing in Daylight, where a black shadow would look dirty. */
const cobaltShadow = '0px 3px 0px 0px #1B2FB8';

/** The hold menu is paper on either ground. */
const menuPaper = {
  fill: universe.paper,
  text: universe.ink,
  quiet: universe.ink2,
  rule: 'rgba(21,48,42,0.14)',
  danger: '#B23A0B',
} as const;

export const talkThemes: Readonly<Record<TalkThemeName, TalkTheme>> = {
  sky: {
    name: 'sky',
    ground: [universe.sky, universe.sky, universe.sky],
    text: universe.label,
    textQuiet: universe.label2,
    textFaint: 'rgba(255,253,242,0.6)',
    newSince: universe.orange,
    danger: '#FF9A84',
    line: 'rgba(255,253,242,0.12)',
    world: '#3A3B42',
    selected: 'rgba(255,253,242,0.08)',
    group: {
      fill: 'transparent',
      shadow: 'none',
      inset: 0,
      out: 0,
      selected: 'rgba(255,253,242,0.08)',
      lifted: '#1B1C22',
    },
    bubbleOther: { fill: universe.paper, text: universe.ink, shadow: universe.shadow.bubbleOther, edge: 'transparent' },
    groupBubble: () => universe.paper,
    nameOf: (personId) => personColourOf(personId).nameOnDark,
    bubbleOwn: { fill: universe.cobalt, text: universe.paper, shadow: universe.shadow.bubbleOwn, edge: 'transparent' },
    quoteOnOther: { bar: universe.cobalt, fill: 'rgba(21,48,42,0.07)', text: universe.ink2 },
    quoteOnOwn: { bar: universe.paper, fill: 'rgba(2,3,8,0.28)', text: universe.paper },
    capsule: { fill: 'rgba(10,20,28,0.55)', edge: universe.glass.edge, text: 'rgba(255,253,242,0.85)' },
    bar: { fill: 'rgba(10,20,28,0.55)', edge: universe.glass.edge, text: universe.label },
    panel: universe.paper,
    card: { shadow: universe.shadow.card },
    input: {
      fill: 'rgba(255,253,242,0.94)',
      text: universe.ink,
      placeholder: universe.ink2,
      edge: 'transparent',
    },
    send: { fill: universe.cobalt, glyph: universe.paper, shadow: universe.shadow.bubbleOwn },
    pill: {
      fill: universe.paper,
      text: universe.ink,
      mine: universe.cobalt,
      edge: 'transparent',
      shadow: '0px 3px 0px 0px rgba(0,0,0,0.25)',
    },
    menu: { ...menuPaper, shadow: '0px 12px 40px 0px rgba(0,0,0,0.45), 0px 4px 0px 0px rgba(0,0,0,0.20)' },
    mentionBand: 'rgba(255,228,77,0.13)',
    dim: 'rgba(2,3,8,0.72)',
    focus: universe.focus,
    focusTone: 'onDark',
    surface: 'dark',
  },
  daylight: {
    name: 'daylight',
    ground: ['#B5CFFF', '#D8E5FF', '#FFF1DC'],
    text: universe.ink,
    textQuiet: '#44564F',
    textFaint: '#44564F',
    newSince: '#98351B',
    danger: '#9E3208',
    line: 'rgba(21,48,42,0.12)',
    world: '#C9D5E4',
    selected: 'rgba(255,255,255,0.85)',
    group: {
      fill: 'rgba(255,255,255,0.82)',
      shadow: '0px 6px 22px 0px rgba(44,70,232,0.09)',
      inset: 14,
      out: 4,
      selected: 'rgba(44,70,232,0.08)',
      lifted: '#FFFFFF',
    },
    bubbleOther: {
      fill: '#FFFFFF',
      text: universe.ink,
      shadow: '0px 2px 0px 0px rgba(44,70,232,0.10), 0px 6px 18px 0px rgba(44,70,232,0.10)',
      edge: 'transparent',
    },
    groupBubble: (personId) => personColourOf(personId).bubbleOnLight,
    nameOf: (personId) => personColourOf(personId).nameOnLight,
    bubbleOwn: { fill: universe.cobalt, text: universe.paper, shadow: cobaltShadow, edge: 'transparent' },
    quoteOnOther: { bar: universe.cobalt, fill: 'rgba(21,48,42,0.07)', text: '#44564F' },
    quoteOnOwn: { bar: universe.paper, fill: 'rgba(2,3,8,0.28)', text: universe.paper },
    capsule: { fill: 'rgba(255,255,255,0.7)', edge: '#FFFFFF', text: '#33459E' },
    bar: { fill: 'rgba(255,255,255,0.72)', edge: 'rgba(255,255,255,0.95)', text: universe.ink },
    panel: 'rgba(255,255,255,0.9)',
    card: { shadow: '0px 3px 0px 0px rgba(21,48,42,0.12), 0px 8px 22px 0px rgba(21,48,42,0.08)' },
    input: { fill: '#FFFFFF', text: universe.ink, placeholder: universe.ink2, edge: 'transparent' },
    send: { fill: universe.cobalt, glyph: universe.paper, shadow: cobaltShadow },
    pill: {
      fill: '#FFFFFF',
      text: universe.ink,
      mine: universe.cobalt,
      edge: 'rgba(21,48,42,0.16)',
      shadow: '0px 2px 0px 0px rgba(21,48,42,0.12), 0px 4px 12px 0px rgba(21,48,42,0.10)',
    },
    menu: { ...menuPaper, shadow: '0px 12px 40px 0px rgba(21,48,42,0.22), 0px 4px 0px 0px rgba(21,48,42,0.16)' },
    mentionBand: 'rgba(255,228,77,0.38)',
    dim: 'rgba(21,48,42,0.36)',
    focus: universe.cobalt,
    focusTone: 'onLight',
    surface: 'light',
  },
};

/** Talk is dark by default (T3 Q1); a person can choose Light in Account (D-151, D-503). */
export const defaultTalkTheme: TalkThemeName = 'sky';
