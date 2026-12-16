import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Keyboard, StyleSheet, View, type HostInstance } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import type { ReelDocument, ThreadEpisode } from '@knowscroll/contracts';
import { radius, spacing, universe } from '@knowscroll/design-tokens';
import {
  Banner,
  CardButton,
  IconButton,
  printedSurface,
  Text,
  useFocusOnMount,
  type ReelPositionHandle,
} from '@knowscroll/ui';
import { ReelEncounter } from './reel-encounter';

/** The picture takes at most this much, so the conversation stays in view. */
const STAGE_HEIGHT = 200;

export interface ThreadPlayerProps {
  readonly scope: AccountScope;
  /** The Reel the person chose to watch. */
  readonly episode: ThreadEpisode;
  /** Another thing is on top (a sheet): the player pauses. */
  readonly paused: boolean;
  /** The screen's handle on the playing Reel, to read where it is when a moment is shared. */
  readonly positionRef: RefObject<ReelPositionHandle | null>;
  /** Tells the thread that this person is on the part, or finished it. Absent where a thread has no places. */
  readonly onPlace: ((part: number, state: 'on' | 'finished') => void) | undefined;
  /** Opens H03's "Share a moment" for the Reel that is playing. */
  readonly onShareMoment: (opened: { readonly document: ReelDocument; readonly positionMs: number }) => void;
  readonly onClose: () => void;
}

/**
 * A Reel of the thread, playing over its messages (D-509). It is there only after the person pressed Watch, so it plays at
 * once. Its part is told to the thread once it is open, and once it has played to its last second. Like and Save are on the
 * full screen. In the app it makes room when the keyboard comes up: it pauses and folds to one line, and keeps its place.
 */
export function ThreadPlayer({
  scope,
  episode,
  paused,
  positionRef,
  onPlace,
  onShareMoment,
  onClose,
}: ThreadPlayerProps) {
  const router = useRouter();
  const { part } = episode;
  const [opened, setOpened] = useState<ReelDocument>();
  const [folded, setFolded] = useState(false);
  // The button that opened it may be gone now, so the player has the focus itself.
  const region = useRef<HostInstance>(null);
  useFocusOnMount(region);
  useEffect(() => {
    const keyboard = Keyboard.addListener('keyboardDidShow', () => setFolded(true));
    return () => keyboard.remove();
  }, []);
  const handleOpened = useCallback(
    (document: ReelDocument) => {
      setOpened(document);
      if (part !== undefined) onPlace?.(part, 'on');
    },
    [onPlace, part],
  );
  const handleFinished = useCallback(() => {
    if (part !== undefined) onPlace?.(part, 'finished');
  }, [onPlace, part]);
  return (
    <View
      ref={region}
      tabIndex={-1}
      role="region"
      aria-label="Player"
      style={styles.player}
      testID="thread-player"
      {...printedSurface()}
    >
      <View style={styles.top}>
        <View style={styles.grows}>
          <Text variant="monoXs" color={universe.ink2}>
            {part === undefined ? 'Reel' : `Part ${String(part)} · Reel`}
          </Text>
          <Text variant="uiS" color={universe.ink} numberOfLines={1}>
            {episode.title}
          </Text>
        </View>
        <IconButton
          icon={folded ? 'chevronDown' : 'chevronUp'}
          label={folded ? 'Open the player' : 'Fold the player'}
          size={44}
          onPress={() => setFolded(!folded)}
        />
        <IconButton icon="close" label="Put the player away" size={44} onPress={onClose} />
      </View>
      {/* Folded, the player stays mounted, hidden and paused: it keeps its place, and no second one starts. */}
      <View style={folded ? styles.hidden : styles.open}>
        {episode.state === 'corrected' ? (
          <Banner kind="corrected" lead="Updated." message="You will see the current version." />
        ) : null}
        <ReelEncounter
          scope={scope}
          assetId={episode.assetId}
          title={episode.title}
          active={!folded && !paused}
          startNow
          positionRef={positionRef}
          onOpened={handleOpened}
          onFinished={part === undefined ? undefined : handleFinished}
          stageMaxHeight={STAGE_HEIGHT}
        />
        <View style={styles.actions}>
          {opened === undefined ? null : (
            <CardButton
              small
              icon="share"
              label="Share a moment"
              onPress={() =>
                onShareMoment({ document: opened, positionMs: positionRef.current?.capture()?.positionMs ?? 0 })
              }
              testID="share-a-moment"
            />
          )}
          <CardButton
            small
            kind="quiet"
            label="Full screen"
            href={`/reel/${episode.assetId}`}
            onPress={() => router.push(`/reel/${episode.assetId}`)}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  player: {
    marginHorizontal: spacing[3],
    paddingLeft: spacing['3.5'],
    paddingRight: spacing['1.5'],
    paddingVertical: spacing['1.5'],
    borderRadius: radius.panel,
    backgroundColor: universe.paper,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  grows: { flex: 1 },
  open: { gap: spacing[2], paddingRight: spacing[2], paddingBottom: spacing['1.5'] },
  hidden: { display: 'none' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
});
