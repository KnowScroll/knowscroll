import { StyleSheet, View } from 'react-native';
import {
  reelAskedWords,
  reelAskWords,
  reelFailureWords,
  reelStateWords,
  REEL_FAILED_WORDS,
  type ReelAsk,
} from '@knowscroll/client-core';
import type {
  ConversationContentProjection,
  PublicPersonRef,
  RoomReelCard,
  RoomReelState,
} from '@knowscroll/contracts';
import { borderWidth, content, radius, spacing, status } from '@knowscroll/design-tokens';
import { Button, Tag, Text } from '@knowscroll/ui';

const titleOf = (card: ConversationContentProjection): string | undefined =>
  card.status === 'available'
    ? card.metadata.title
    : card.status === 'corrected'
      ? card.current.metadata.title
      : undefined;

/**
 * What stands under a shared Scroll about making a Reel of it (V6_P10, V5_04 board 6). "Make it a Reel" only while the room may ask; a
 * request that is live shows how it stands in its place, so there is one ask at a time; a Reel the engine made today and that did not pass
 * its check says so (the server turns a failure that used nothing back into the button); a Reel that is ready opens in the Reel player. Words an ask left (a limit met) sit under the button, which stays: the ask can be made later.
 * The words are live so a screen reader hears the queue move.
 */
export function ReelRequest({
  reel,
  ask,
  onAsk,
  onOpenReel,
}: {
  readonly reel: RoomReelState;
  /** The ask this screen last made for this card, when there is one. */
  readonly ask: ReelAsk | undefined;
  /** Absent when nobody can ask here (the room cannot be posted in). */
  readonly onAsk: (() => void) | undefined;
  readonly onOpenReel: ((assetId: string) => void) | undefined;
}) {
  const stateWords = reelStateWords(reel);
  const asking = ask?.outcome === 'asking';
  const askWords = ask === undefined || ask.outcome === 'asking' ? undefined : reelAskWords(ask.outcome);
  return (
    <View style={styles.request} testID="reel-request">
      {reel.state === 'can_ask' && onAsk !== undefined ? (
        <Button label="Make it a Reel" size="sm" icon="play" busy={asking} onPress={onAsk} testID="make-reel" />
      ) : null}
      {reel.state === 'ready' && onOpenReel !== undefined ? (
        <Button
          label="Open the Reel"
          size="sm"
          variant="primary"
          icon="play"
          onPress={() => onOpenReel(reel.reel.assetId)}
          testID="open-made-reel"
        />
      ) : null}
      {stateWords === undefined ? null : (
        <View accessibilityLiveRegion="polite" style={styles.words}>
          <Text variant="metaS" color={reel.state === 'failed' ? status.danger.foreground : content.ink2}>
            {stateWords}
          </Text>
          {reel.state === 'failed' ? (
            <Text variant="metaS" color={content.ink2}>
              {reelFailureWords(true)}
            </Text>
          ) : null}
        </View>
      )}
      {askWords === undefined || reel.state !== 'can_ask' ? null : (
        <View accessibilityLiveRegion="polite">
          <Text variant="metaS" color={content.ink2} testID="reel-ask-words">
            {askWords}
          </Text>
        </View>
      )}
    </View>
  );
}

/**
 * The card the Reel queue posted: the Reel somebody asked for, or "could not make this one". It has no author and no words of its own, so it
 * stands on the side of the room and no one replies to it. "<Name> asked for the Reel" is there only when the server named the person.
 */
export function PostedReelCard({
  card,
  askedBy,
  onOpenReel,
}: {
  readonly card: RoomReelCard;
  readonly askedBy: PublicPersonRef | undefined;
  readonly onOpenReel: ((assetId: string) => void) | undefined;
}) {
  if (card.state === 'failed')
    return (
      <View style={[styles.card, styles.failedCard]} testID="reel-card-failed">
        <Text variant="monoXs" color={status.danger.foreground}>
          {REEL_FAILED_WORDS}
        </Text>
        <Text variant="ui" numberOfLines={2}>
          {titleOf(card.scroll) ?? 'This Scroll'}
        </Text>
        <Text variant="metaS" color={content.ink2}>
          {reelFailureWords(card.engineRan)}
        </Text>
      </View>
    );
  const title = titleOf(card.reel);
  const asked = reelAskedWords(askedBy?.displayName);
  return (
    <View style={styles.card} testID="reel-card">
      <View style={styles.tags}>
        <Tag label="Reel" />
      </View>
      {asked === undefined ? null : (
        <Text variant="monoXs" color={content.ink2}>
          {asked}
        </Text>
      )}
      <Text variant="ui" numberOfLines={2}>
        {title ?? 'No longer available'}
      </Text>
      {title === undefined || onOpenReel === undefined ? null : (
        <View style={styles.actions}>
          <Button
            label="Open"
            size="sm"
            variant="ink"
            onPress={() => onOpenReel(card.reel.target.assetId)}
            testID="open-reel-card"
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  request: { gap: spacing[2], alignItems: 'flex-start' },
  words: { gap: spacing['0.5'] },
  card: {
    alignSelf: 'flex-start',
    gap: spacing[2],
    maxWidth: '82%',
    padding: spacing[3],
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.card,
    backgroundColor: content.paper,
  },
  failedCard: { borderColor: status.danger.edge },
  tags: { flexDirection: 'row', gap: spacing[2] },
  actions: { flexDirection: 'row', gap: spacing[2] },
});
