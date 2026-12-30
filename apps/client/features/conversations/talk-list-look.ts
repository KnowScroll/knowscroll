import { talkThemes, universe, type TalkThemeName } from '@knowscroll/design-tokens';
import { useTalkTheme } from '@knowscroll/ui';

/**
 * The Talk list's colours, from the Talk theme in force (D-154, D-503): cream on the dark sky, ink in Daylight. The rows
 * are the same either way.
 */
export function useTalkListLook() {
  return talkListLook(useTalkTheme().name);
}

/** The look for a named theme; the hook reads the theme in force. */
export function talkListLook(name: TalkThemeName) {
  const theme = talkThemes[name];
  const dark = name === 'sky';
  return {
    dark,
    /** The `tone` a frame or a state block takes. */
    tone: dark ? ('space' as const) : ('paper' as const),
    /** The phone's clock and battery over the list's ground (`useStatusIcons`). */
    icons: dark ? ('light' as const) : ('dark' as const),
    /** The focus ring that shows on the list's ground (D-006 n): yellow on the sky, cobalt in Daylight. */
    focusTone: theme.focusTone,
    text: theme.text,
    quiet: theme.textQuiet,
    rule: theme.line,
    /** A kind's tile: paper on the sky, ink in Daylight, with the glyph the other way round. */
    tile: dark ? universe.paper : universe.ink,
    tileGlyph: dark ? universe.ink : universe.paper,
    /** Behind the row that is open or pressed. */
    tint: theme.selected,
  };
}
