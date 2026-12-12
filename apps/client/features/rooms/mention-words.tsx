import type { ReactNode } from 'react';
import { Text as NativeText } from 'react-native';
import { mentionSpans } from '@knowscroll/client-core';
import type { RoomKit, RoomMention } from '@knowscroll/contracts';
import { content, printed } from '@knowscroll/design-tokens';
import { residentColourOf } from './identity/room-emblem';
import { contrastOf } from './identity/room-ground';
import { personColourOf } from './person-look';

/** How a chip is drawn: the colour of its words, its tint and what a screen reader says it is. */
interface ChipLook {
  readonly color: string;
  readonly backgroundColor: string;
  readonly label: string;
  readonly words: string;
}

/** A hex colour with an alpha, for a tint of the person's or resident's own colour. */
const tinted = (hex: string, alpha: number): string =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;

/**
 * V6 P05's chip: a person is `@DisplayName` in their colour (the text holds their handle; the chip shows who it is), a
 * resident is `@Name` in its colour, and the reader's own name is yellow. On the reader's own bubble every chip is cream
 * on a lighter wash. A screen reader hears "mentions Lena"; a resident keeps "resident, AI".
 */
function chipLook(
  mention: RoomMention,
  context: {
    readonly onOwnBubble: boolean;
    readonly ownPersonId: string | undefined;
    readonly kit: RoomKit | undefined;
  },
): ChipLook {
  const { onOwnBubble, ownPersonId, kit } = context;
  if (mention.kind === 'person') {
    const { person } = mention;
    const words = `@${person.displayName}`;
    const label = `mentions ${person.displayName}`;
    if (onOwnBubble) return { color: content.continue, backgroundColor: tinted(printed.onAccent, 0.22), label, words };
    if (person.personId === ownPersonId)
      return { color: content.onContinue, backgroundColor: content.continue, label, words };
    const colour = personColourOf(person.personId);
    return { color: colour, backgroundColor: tinted(colour, 0.14), label, words };
  }
  const { resident } = mention;
  const words = `@${resident.name}`;
  const label = `mentions ${resident.name}, resident, AI`;
  if (onOwnBubble) return { color: content.continue, backgroundColor: tinted(printed.onAccent, 0.22), label, words };
  const colour = kit === undefined ? undefined : residentColourOf(kit, resident.inhabitant);
  // A swatch too light to read as words on the page is drawn in ink, and its colour stays in the tint.
  const readable = colour !== undefined && contrastOf(colour, printed.onAccent) >= 4.5 ? colour : content.ink;
  return {
    color: readable,
    backgroundColor: tinted(colour ?? printed.ink, colour === undefined ? 0.08 : 0.18),
    label,
    words,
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
    readonly kit: RoomKit | undefined;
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
        style={{ color: look.color, backgroundColor: look.backgroundColor, fontWeight: '700' }}
      >
        {look.words}
      </NativeText>
    );
  });
}
