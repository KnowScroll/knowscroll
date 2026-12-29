import type { TextStyle } from 'react-native';
import { fontFamily, letterSpacing, story, type StoryTypeName } from '@knowscroll/design-tokens';

/** The style of a kind of words at a size. */
export function storyStyle(type: StoryTypeName, size: number): TextStyle {
  const { font, weight, line, tracking } = story.type[type];
  return {
    fontFamily: fontFamily[font],
    fontWeight: `${weight}`,
    fontSize: size,
    lineHeight: Math.round(size * line * 10) / 10,
    letterSpacing: letterSpacing(size, tracking),
  };
}
