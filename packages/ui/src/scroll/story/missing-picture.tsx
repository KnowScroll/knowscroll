import { useCallback } from 'react';
import { StyleSheet } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import type { Staging } from '@knowscroll/scroll-model/stage';
import { Banner } from '../../status/banner';
import { loadPageAgain } from '../../status/load-page-again';
import type { Look, Motion } from './motion';
import { Moving } from './moving';
import { useMissingDrawings } from './use-late';

const ABOVE_GROUND = 100;

/**
 * The drawings did not arrive, and trying again did not help. It stands on the ground line, where the drawing would be, and offers what a
 * screen that did not arrive offers. The words can still be read.
 */
export function MissingPicture({ staging, motion }: { readonly staging: Staging; readonly motion: Motion }) {
  const missing = useMissingDrawings(staging);
  const placeAt = useCallback(({ ground }: Look) => ({ opacity: 1, y: ground - ABOVE_GROUND }), []);
  if (!missing) return null;
  return (
    <Moving motion={motion} placeAt={placeAt} pointerEvents="box-none" style={styles.place}>
      <Banner
        kind="error"
        lead="The picture didn't load."
        message="Your place is kept."
        action={{ label: 'Try again', onPress: () => void loadPageAgain() }}
      />
    </Moving>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', top: 0, left: story.side.left, right: story.side.right },
});
