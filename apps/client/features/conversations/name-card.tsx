import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, spacing, universe } from '@knowscroll/design-tokens';
import {
  CardSheet,
  Icon,
  PressScale,
  Text,
  Travel,
  useDisplay,
  useFocusRing,
  type CardPlace,
  type IconName,
  type Spot,
} from '@knowscroll/ui';
import { closeThen } from '../../platform/close-then';
import { SharedList, WaysOut, type Asking, type ChatActions } from './name-card-parts';
import { PersonAvatar } from './person-avatar';

const FACE = 84;
/** From the top of the card to the top of the face: the card's handle, and a little air. */
const FACE_TOP = 31;
/** A tile is this wide at least, so its words fit; with larger text fewer stand in a row. */
const TILE = 78;

function Tile({
  icon,
  words,
  label,
  main = false,
  onPress,
}: {
  readonly icon: IconName;
  readonly words: string;
  /** Its name, where the words on it are short for more. */
  readonly label: string;
  readonly main?: boolean;
  readonly onPress: () => void;
}) {
  const focus = useFocusRing('onLight');
  const { textScale } = useDisplay();
  const ink = main ? universe.paper : universe.ink;
  return (
    <PressScale
      {...focus.props}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.tile, { minWidth: TILE * textScale }, main ? styles.main : null, focus.style]}
    >
      <Icon name={icon} size={22} color={ink} />
      <Text variant="metaS" color={ink} align="center">
        {words}
      </Text>
    </PressScale>
  );
}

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
  const { peer, muted, accountDeleted, onUniverse, onStartThread, onMute, onReport } = chat;
  const { reducedMotion } = useDisplay();
  const [asking, setAsking] = useState<Asking>();
  const [landed, setLanded] = useState(false);
  /** A sheet to open once this one has gone: a phone shows only one at a time. */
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
              <Tile
                icon="universe"
                words="Universe"
                label={`Visit ${peer.displayName}’s universe`}
                onPress={() => closeThen(onClose, onUniverse)}
              />
            )}
            {onStartThread === undefined ? null : (
              <Tile
                main
                icon="branch"
                words="Start thread"
                label="Start thread"
                onPress={() => thenSheet(onStartThread)}
              />
            )}
            <Tile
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
  tile: {
    flex: 1,
    minHeight: 70,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing[2],
    borderRadius: radius.edgeTab,
    backgroundColor: universe.paper2,
  },
  main: { backgroundColor: universe.cobalt, boxShadow: '0px 3px 0px 0px #1B2FB8' },
  out: { paddingTop: 6 },
});
