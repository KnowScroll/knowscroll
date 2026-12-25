import { useState } from 'react';
import { turnCode } from '@knowscroll/client-core';
import { fromBox, inBox } from '../emoji/box-emoji';

/** The most letters a message can have. A party emoji counts as its code, which is what is sent. */
const MAX_LENGTH = 2000;

interface Range {
  readonly start: number;
  readonly end: number;
}
const at = (place: number): Range => ({ start: place, end: place });

/**
 * The words in the message box and where the cursor is. `value` is the message as it is sent and kept; `box` is the same as it
 * stands in the box, where a browser has one letter for each party emoji. Every place here is one in `box`.
 */
export function useMessageBox(
  value: string,
  onChange: (message: string) => void,
  emojiOf: (code: string) => string | undefined,
) {
  const box = inBox(value);
  const [range, setRange] = useState(at(box.length));
  const [selection, setSelection] = useState<Range>();
  /** Writes this in the box, with the cursor at `caret`. Says no when the message would be too long. */
  const write = (text: string, caret: number, moveCursor = true): boolean => {
    const message = fromBox(text);
    if (message.length > MAX_LENGTH) return false;
    onChange(message);
    const next = at(inBox(fromBox(text.slice(0, caret))).length);
    setRange(next);
    setSelection(moveCursor ? next : undefined);
    return true;
  };
  return {
    box,
    caret: range.end,
    /** Given only just after the app moved the cursor. At all other times it is the person's own. */
    selection,
    maxLength: MAX_LENGTH - (value.length - box.length),
    write,
    /** What the person typed. A code that is now whole turns into its emoji. */
    typed: (next: string): void => {
      const caret = Math.max(0, Math.min(next.length, range.end + next.length - box.length));
      const turned = turnCode(next, caret, emojiOf);
      if (inBox(fromBox(turned.text)) !== next && write(turned.text, turned.caret)) return;
      const message = fromBox(next);
      // The box counts letters itself. Only a pasted letter that stands for a long code gets past that.
      if (message.length > MAX_LENGTH && message.length > value.length) return;
      setRange(at(caret));
      setSelection(undefined);
      onChange(message);
    },
    moved: (next: Range): void => {
      setRange(next);
      setSelection(undefined);
    },
    /** Puts this where the cursor is, in place of what is selected, or of what stands from `from` to the cursor. */
    insert: (text: string, { from = range.start, moveCursor = true }: { from?: number; moveCursor?: boolean } = {}) =>
      write(box.slice(0, from) + inBox(text) + box.slice(range.end), from + inBox(text).length, moveCursor),
  };
}
