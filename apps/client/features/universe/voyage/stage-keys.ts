/**
 * Which key presses the voyage's stage hears, wherever the keyboard is on the Universe screen (#932). The stage used to hear
 * a key only while the stage itself had focus, so after a tap on the rail, a place or a chip `+ - W A S D I J K L P T Y`
 * did nothing. These are the rules for taking such a key from the whole page; `use-stage-keys.web.ts` listens for it.
 */

/** What of a keyboard event the rules read. */
export interface StageKeyEvent {
  readonly key: string;
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly isComposing?: boolean;
  readonly defaultPrevented?: boolean;
  readonly target: unknown;
}

/** Where a key is meant for the thing that has focus: typing, a slider, a list of choices. */
const OWN_KEYS =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="searchbox"], ' +
  '[role="combobox"], [role="spinbutton"], [role="slider"], [role="listbox"], [role="menu"]';
/** An open sheet, card or search holds the keyboard: the page behind it is not steered. */
const OPEN_DIALOG = '[role="dialog"], [aria-modal="true"]';

/**
 * The part of the page the keys belong to: the Universe screen's own element (`key-scope.ts`). A key counts only while
 * the keyboard is inside it, so it never fires from the tab bar, another screen or the page itself (WCAG 2.1.4).
 */
export interface KeyScope {
  /** Whether the event's target is inside the Universe screen. */
  readonly contains: (target: unknown) => boolean;
  /** Whether a dialog or sheet inside the Universe screen is open. */
  readonly dialogOpen: () => boolean;
}

/** What an element answers to the question the rules ask of it. */
interface PageElement {
  closest?: (selector: string) => unknown;
}

/**
 * The name to hand the controller (`controller.key`), or null when the press is not the Universe's: a key from outside
 * the Universe screen, a key meant for a field being typed in, a press with Ctrl, Cmd or Alt (the person's own
 * shortcuts, and Alt+Arrow is the browser's Back), Enter and Space (they activate the button that has focus), Tab and
 * Escape (their own jobs), a press something else already took, anything while a dialog of the screen is open, and any
 * key the Universe has no use for.
 */
export function stageKeyOf(event: StageKeyEvent, scope: KeyScope): string | null {
  const { key } = event;
  if (event.defaultPrevented === true || event.isComposing === true) return null;
  if (event.altKey === true || event.ctrlKey === true || event.metaKey === true) return null;
  if (key === ' ' || key === 'Enter' || key === 'Tab' || key === 'Escape') return null;
  // One character (a letter, + - =) or an arrow or Home: the controller's whole list, and nothing it would only answer
  // by stopping the camera.
  if (key.length !== 1 && !key.startsWith('Arrow') && key !== 'Home') return null;
  if (!scope.contains(event.target)) return null;
  const target = event.target as PageElement;
  if (typeof target.closest === 'function' && (target.closest(OWN_KEYS) || target.closest(OPEN_DIALOG))) return null;
  return scope.dialogOpen() ? null : key;
}

/** The scope of a screen's element: its descendants, and the dialogs open inside it. */
export function scopeOf(root: {
  contains: (target: never) => boolean;
  querySelector: (selector: string) => unknown;
}): KeyScope {
  return {
    contains: (target) => typeof target === 'object' && target !== null && root.contains(target as never),
    dialogOpen: () => root.querySelector(OPEN_DIALOG) !== null,
  };
}
