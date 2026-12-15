import type { ReactNode } from 'react';
import { StyleSheet, Text as NativeText } from 'react-native';
import { mentionSpans } from '@knowscroll/client-core';
import type { RoomMention } from '@knowscroll/contracts';
import { mentionChipOf, type MentionChip } from '@knowscroll/design-tokens';
import { residentColourOf } from './identity/room-emblem';

/** How a chip is drawn, and what a screen reader says it is. */
interface ChipLook extends MentionChip {
  readonly label: string;
  readonly words: string;
}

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
      label: `mentions ${displayName}`,
      words: `@${displayName}`,
    };
  }
  const { resident } = mention;
  return {
    ...mentionChipOf({ kind: 'resident', colour: residentColourOf(resident.colour) }, context.onOwnBubble),
    label: `mentions ${resident.name}, resident, AI`,
    words: `@${resident.name}`,
  };
}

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
  if (mentions === undefined || mentions.length === 0) return text;
  return mentionSpans(text, mentions).map((span, index) => {
    if (span.kind === 'words') return span.text;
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
