import { dialogIsOpen, stageKeyOf, type StageKeyEvent } from './stage-keys';

/** An element that answers `closest` for the selectors it is told it matches. */
const element = (matches: readonly string[] = []) => ({
  closest: (selector: string) => (matches.some((word) => selector.includes(word)) ? {} : null),
});
const press = (key: string, extra: Partial<StageKeyEvent> = {}): StageKeyEvent => ({
  key,
  target: element(),
  ...extra,
});
const noDialog = { dialogOpen: () => false };

describe('the keys the voyage takes from the whole page (#932)', () => {
  it.each(['+', '=', '-', 'w', 'A', 's', 'D', 'i', 'J', 'k', 'l', 'p', 'T', 'y', 'm', 'ArrowLeft', 'ArrowUp', 'Home'])(
    'takes %s with a button, not the stage, in focus',
    (key) => {
      expect(stageKeyOf(press(key), noDialog)).toBe(key);
    },
  );

  it('leaves Enter and Space to the button that has focus, and Tab and Escape to their own jobs', () => {
    for (const key of ['Enter', ' ', 'Tab', 'Escape']) expect(stageKeyOf(press(key), noDialog)).toBeNull();
  });

  it('leaves a key the Universe has no use for', () => {
    for (const key of ['Shift', 'Control', 'Backspace', 'F5', 'PageDown', 'Delete']) {
      expect(stageKeyOf(press(key), noDialog)).toBeNull();
    }
  });

  it('leaves a key to a field being typed in, and to a slider or a list of choices', () => {
    for (const field of ['input', 'textarea', 'select', 'contenteditable', 'role="textbox"', 'role="slider"']) {
      expect(stageKeyOf({ key: 'w', target: element([field]) }, noDialog)).toBeNull();
    }
  });

  it('leaves a key to a sheet that has it, and to every key while a dialog is open anywhere', () => {
    expect(stageKeyOf({ key: '+', target: element(['role="dialog"']) }, noDialog)).toBeNull();
    expect(stageKeyOf(press('+'), { dialogOpen: () => true })).toBeNull();
  });

  it('leaves Ctrl, Cmd and Alt presses to the person (Alt+Arrow is the browser’s Back)', () => {
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey'] as const) {
      expect(stageKeyOf(press('ArrowLeft', { [modifier]: true }), noDialog)).toBeNull();
      expect(stageKeyOf(press('-', { [modifier]: true }), noDialog)).toBeNull();
    }
  });

  it('leaves a press something else already took, and one being composed', () => {
    expect(stageKeyOf(press('w', { defaultPrevented: true }), noDialog)).toBeNull();
    expect(stageKeyOf(press('w', { isComposing: true }), noDialog)).toBeNull();
  });

  it('takes a press whose target is not an element (the window, the document)', () => {
    expect(stageKeyOf({ key: '+', target: null }, noDialog)).toBe('+');
    expect(stageKeyOf({ key: '+', target: {} }, noDialog)).toBe('+');
  });

  it('knows whether the page has a dialog open', () => {
    expect(dialogIsOpen({ querySelector: () => null })).toBe(false);
    expect(dialogIsOpen({ querySelector: () => ({}) })).toBe(true);
  });
});
