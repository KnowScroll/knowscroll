import { StyleSheet, View } from 'react-native';
import type { ReelAsk } from '@knowscroll/client-core';
import type { ConversationContentProjection, RoomReelState } from '@knowscroll/contracts';
import { spacing, universe } from '@knowscroll/design-tokens';
import { CardButton, EmojiWords, Tag, Text } from '@knowscroll/ui';
import { useChatPaper } from './chat-paper';
import { ReelRequest } from './reel-cards';

/** The Reel part of a Scroll card as the card needs it: the server's state, the ask this screen made for it, and what pressing does. */
interface ReelOnCard {
  readonly state: RoomReelState;
  readonly ask: ReelAsk | undefined;
  readonly onAsk: (() => void) | undefined;
  readonly onOpenReel: (assetId: string) => void;
}

/**
 * A Reel or Scroll that was shared into a room (not an anchored moment): what it is, the note it came with, and what the room
 * can do with it: start a thread, and make a Reel of a Scroll.
 */
export function SharedCard({
  card,
  note,
  onStartThread,
  reel,
}: {
  readonly card: ConversationContentProjection;
  readonly note: string | undefined;
  /** Absent in a room that is closed: nothing can be started there. */
  readonly onStartThread: (() => void) | undefined;
  /** What the room can do about a Reel of this Scroll, and how an ask stands (v6 5.7); absent for a card no Reel can be made of. */
  readonly reel: ReelOnCard | undefined;
}) {
  const paper = useChatPaper();
  const metadata =
    card.status === 'available' ? card.metadata : card.status === 'corrected' ? card.current.metadata : undefined;
  return (
    <View style={paper.style} {...paper.surface} testID="shared-card">
      {metadata === undefined ? (
        <Text variant="meta" color={universe.ink2}>
          No longer available
        </Text>
      ) : (
        <>
          <View style={styles.tags}>
            <Tag label={metadata.kind === 'reel' ? 'Reel' : 'Scroll'} />
            {card.status === 'corrected' ? <Tag variant="corrected" label="Updated" /> : null}
          </View>
          <Text variant="cardTitle" color={universe.ink} numberOfLines={3}>
            {metadata.title}
          </Text>
        </>
      )}
      {note === undefined ? null : (
        <Text variant="bodyS" color={universe.ink}>
          <EmojiWords variant="bodyS">{note}</EmojiWords>
        </Text>
      )}
      <View style={styles.actions}>
        {metadata === undefined || onStartThread === undefined ? null : (
          <CardButton label="Start a thread" small inMessage onPress={onStartThread} testID="start-thread" />
        )}
        {reel === undefined ? null : (
          <ReelRequest reel={reel.state} ask={reel.ask} onAsk={reel.onAsk} onOpenReel={reel.onOpenReel} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tags: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing[2] },
  actions: { alignItems: 'flex-end', gap: spacing[2] },
});
