/**
 * What the reader of a Scroll is handed by the screen it is on: the moves beyond reading, and the words for the ways on.
 */

/** What the app can do for the reader beyond reading: each is also a button, so no key or gesture stands alone. */
export interface ReaderCommands {
  readonly universe?: (() => void) | undefined;
  readonly ask?: () => void;
  readonly format?: (() => void) | undefined;
  readonly nextTopic?: () => void;
  /** The ••• sheet's other rows (V3 G5), each also a key; absent where the screen cannot do it (a thread's reader has no Save). */
  readonly save?: (() => void) | undefined;
  /** Like this Scroll or take the like back, as the ♡ at the foot does (D-429); absent where the screen has no Like (a thread's reader). */
  readonly like?: (() => void) | undefined;
  readonly shareMoment?: (() => void) | undefined;
  readonly report?: (() => void) | undefined;
  /** Opens Ask from here anchored to a paragraph, with the passage the reader selected as the draft question (D-244). */
  readonly askAbout?: ((stopId: string, passage: string) => void) | undefined;
}

/** Runs a command the app may not provide; whether it ran is whether the key or swipe was used. */
export function run(command: (() => void) | undefined): boolean {
  if (command === undefined) return false;
  command();
  return true;
}

/** A Part as the end of the Scroll offers it: only an admitted continuation is ever shown. */
export interface NextPartPeek {
  /** "Part 2". */
  readonly label: string;
  readonly title: string;
  readonly onPress: () => void;
}

/** What the reader says when it was opened by a move to the next Part. */
export interface PartArrival {
  /** The Part now on screen: "Part 2". */
  readonly part: string;
  /** The Part left behind, whose place is kept: "Part 1". */
  readonly from: string;
}

/** Where the reader is. The cover is a place of its own: who has seen only the cover has read no paragraph. */
export type ReaderPlace = { readonly kind: 'cover' } | { readonly kind: 'paragraph'; readonly stopId: string };

/** What a screen can ask of the reader drawing its Scroll. */
export interface ReaderHandle {
  readonly capture: () => ReaderPlace;
  readonly jumpToStop: (stopId: string) => void;
  /** Shows or hides every picture's text version; false when the Scroll has nothing to show as words. */
  readonly toggleTextVersion: () => boolean;
  /** What the ••• sheet needs to draw its rows now. */
  readonly view: () => ReaderView;
}

/** The reader's state as the ••• sheet draws it. */
export interface ReaderView {
  readonly hasTextVersion: boolean;
  readonly textVersionOn: boolean;
}
