import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { spacing, universe } from '@knowscroll/design-tokens';
import { CardSheet, Text, Travel, useDisplay, type CardPlace, type Spot } from '@knowscroll/ui';
import { closeThen, onceGone } from '../../platform/close-then';
import { CardTile } from './card-tile';
import { SharedList, WaysOut, type Asking, type ChatActions } from './name-card-parts';
import { PersonAvatar } from './person-avatar';

const FACE = 84;
/** From the top of the card to the top of the face: the card's handle, and a little air. */
const FACE_TOP = 31;
export interface NameCardProps extends ChatActions {
  readonly visible: boolean;
  readonly onClose: () => void;
  /** Where the face stood that opened it: it travels from there into the card. */
  readonly from: Spot | undefined;
}

/**
 * The card behind a friend's face and name (D-505): who they are, whole; their universe, a thread, mute; what the two
 * share; and the ways out. It holds everything the old ⋯ menu did. What can't be done has no button.
 */
export function NameCard({ visible, onClose, from, ...chat }: NameCardProps) {
  const { peer, muted, accountDeleted, onUniverse, onStartThread, onSearch, onMute, onReport } = chat;
  const { reducedMotion } = useDisplay();
  const [asking, setAsking] = useState<Asking>();
  const [landed, setLanded] = useState(false);
  /** What to open once this one has gone: a phone shows only one sheet at a time. */
  const next = useRef<() => void>(undefined);
  const travels = visible && from !== undefined && !landed && !reducedMotion;
  const face = <PersonAvatar person={peer} size={FACE} />;
  const thenSheet = (open: () => void) => {
    next.current = open;
    onClose();
  };
  const flight = (card: CardPlace | undefined) =>
    !travels || card === undefined ? null : (
      <Travel
        from={from}
        to={{ x: card.x + (card.width - FACE) / 2, y: card.y + FACE_TOP, size: FACE }}
        onArrive={() => setLanded(true)}
        testID="travelling-face"
      >
        {face}
      </Travel>
    );
  return (
    <CardSheet
      visible={visible}
      label={peer.displayName}
      onClose={onClose}
      onGone={() => {
        setAsking(undefined);
        setLanded(false);
        next.current?.();
        next.current = undefined;
      }}
      over={flight}
      testID="name-card"
      head={
        <View style={styles.head}>
          <View style={travels ? styles.onItsWay : null}>{face}</View>
          <Text variant="heading" heading={2} color={universe.ink} align="center" style={styles.name}>
            {peer.displayName}
          </Text>
          {accountDeleted ? null : (
            <Text variant="notice" color={universe.ink2} align="center">
              {`@${peer.handle}`}
            </Text>
          )}
        </View>
      }
    >
      {asking === undefined ? (
        <>
          <View style={styles.tiles}>
            {onUniverse === undefined ? null : (
              <CardTile
                icon="universe"
                words="Universe"
                label={`Visit ${peer.displayName}’s universe`}
                onPress={() => closeThen(onClose, onUniverse)}
              />
            )}
            {onStartThread === undefined ? null : (
              <CardTile
                main
                icon="branch"
                words="Start thread"
                label="Start thread"
                onPress={() => thenSheet(onStartThread)}
              />
            )}
            <CardTile
              icon="search"
              words="Search"
              label="Search this chat"
              onPress={() => {
                next.current = onceGone(onClose, onSearch);
              }}
            />
            <CardTile
              icon={muted ? 'bell' : 'bellOff'}
              words={muted ? 'Unmute' : 'Mute'}
              label={muted ? 'Unmute notifications' : 'Mute notifications'}
              onPress={() => onMute(!muted)}
            />
          </View>
          <SharedList shared={chat.shared} complete={chat.complete} go={(open) => closeThen(onClose, open)} />
        </>
      ) : null}
      <View style={styles.out}>
        <WaysOut {...chat} asking={asking} onAsk={setAsking} onReport={() => thenSheet(onReport)} />
      </View>
    </CardSheet>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', paddingTop: FACE_TOP - 24 },
  onItsWay: { opacity: 0 },
  name: { marginTop: 10 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[3], marginBottom: spacing[4] },
  out: { paddingTop: 6 },
});
