import type { ReactNode } from 'react';
import { StyleSheet, Text as NativeText } from 'react-native';
import { mentionSpans } from '@knowscroll/client-core';
import type { RoomMention } from '@knowscroll/contracts';
import { EmojiWords } from '@knowscroll/ui';
import { mentionChipOf, type MentionChip } from '@knowscroll/design-tokens';
import { residentColourOf } from './identity/room-emblem';

/** How a chip is drawn, and what a screen reader says it is. */
interface ChipLook extends MentionChip {
  readonly label: string;
  readonly words: string;
}

/** "mentions Lena"; a resident keeps "resident, AI". */
const spokenMention = (mention: RoomMention): string =>
  mention.kind === 'person'
    ? `mentions ${mention.person.displayName}`
    : `mentions ${mention.resident.name}, resident, AI`;

/**
 * A mention's chip (D-502): a person's in the colour of their face, yours in solid yellow, a resident's in a pale tint of
 * its colour with an edge. The text holds a person's handle; the chip shows their name. A screen reader hears "mentions
 * Lena"; a resident keeps "resident, AI".
 */
function chipLook(
  mention: RoomMention,
  context: {
    readonly onOwnBubble: boolean;
    readonly ownPersonId: string | undefined;
  },
): ChipLook {
  if (mention.kind === 'person') {
    const { personId, displayName } = mention.person;
    const who = personId === context.ownPersonId ? ({ kind: 'you' } as const) : ({ kind: 'person', personId } as const);
    return {
      ...mentionChipOf(who, context.onOwnBubble),
      label: spokenMention(mention),
      words: `@${displayName}`,
    };
  }
  const { resident } = mention;
  return {
    ...mentionChipOf({ kind: 'resident', colour: residentColourOf(resident.colour) }, context.onOwnBubble),
    label: spokenMention(mention),
    words: `@${resident.name}`,
  };
}

/** The same words as a screen reader says them where the whole message is read at once: "mentions Lena" for a chip. */
export const spokenWords = (text: string, mentions: readonly RoomMention[] | undefined): string =>
  mentions === undefined
    ? text
    : mentionSpans(text, mentions)
        .map((span) => (span.kind === 'words' ? span.text : spokenMention(span.mention)))
        .join('');

/**
 * A message's words with each stored mention drawn as a chip. With nothing mentioned it is the text itself, so a plain
 * message stays one run of words. The cut is by the stored offsets (`mentionSpans`), never by searching the text again.
 */
export function mentionedWords(
  text: string,
  mentions: readonly RoomMention[] | undefined,
  context: {
    readonly onOwnBubble: boolean;
    readonly ownPersonId: string | undefined;
  },
): ReactNode {
  if (mentions === undefined || mentions.length === 0) return <EmojiWords variant="bubble">{text}</EmojiWords>;
  return mentionSpans(text, mentions).map((span, index) => {
    if (span.kind === 'words')
      return (
        <EmojiWords key={`words-${String(index)}`} variant="bubble">
          {span.text}
        </EmojiWords>
      );
    const look = chipLook(span.mention, context);
    return (
      <NativeText
        key={`${String(index)}:${String(span.mention.start)}`}
        accessibilityLabel={look.label}
        style={[
          styles.chip,
          { color: look.text, backgroundColor: look.fill },
          look.edge === null ? null : { borderWidth: 1.5, borderColor: look.edge },
        ]}
      >
        {look.words}
      </NativeText>
    );
  });
}

const styles = StyleSheet.create({ chip: { fontWeight: '600', borderRadius: 5, paddingHorizontal: 4 } });
