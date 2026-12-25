import { markWords } from '@knowscroll/client-core';
import { EmojiWords, FoundText, Text, type TextProps } from '@knowscroll/ui';

/** A text, with the words marked that somebody searched for, if anybody did. */
export function MarkedText({
  found,
  children,
  ...text
}: Omit<TextProps, 'children'> & { readonly found: string | undefined; readonly children: string }) {
  return found === undefined ? (
    <Text {...text}>
      <EmojiWords variant={text.variant}>{children}</EmojiWords>
    </Text>
  ) : (
    <FoundText {...text} pieces={markWords(children, found)} />
  );
}
