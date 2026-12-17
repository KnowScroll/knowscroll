import { createContext, useContext } from 'react';
import { useDisplay } from '../display/display';

/** An emoji of a text, as it is drawn. */
export interface EmojiLook {
  /** What the message holds: the emoji's own character, or a party emoji's code between colons. */
  readonly text: string;
  /** A party emoji: its code and what it is called. */
  readonly party?: { readonly code: string; readonly name: string } | undefined;
  /** Where its moving picture is, if it has one. */
  readonly moving?: string | undefined;
}

export interface EmojiSetting {
  /** Cuts a text into words and emoji. Without an app around it every text is words. */
  readonly cut: (text: string) => readonly (string | EmojiLook)[];
  /** The text as a screen reader says it: a party emoji by its name. */
  readonly say: (text: string) => string;
  /** The person's own switch. */
  readonly moving: boolean;
}

export const EmojiContext = createContext<EmojiSetting>({
  cut: (text) => (text === '' ? [] : [text]),
  say: (text) => text,
  moving: true,
});

/** How emoji are drawn here. They move only if the person's switch is on and nothing asks for less motion. */
export function useEmoji(): EmojiSetting {
  const setting = useContext(EmojiContext);
  const { reducedMotion } = useDisplay();
  return { ...setting, moving: setting.moving && !reducedMotion };
}
