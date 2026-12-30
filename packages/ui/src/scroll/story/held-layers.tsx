import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Staging } from '@knowscroll/scroll-model/stage';
import { MissingPicture } from './missing-picture';
import { Pinned } from './pinned';
import { ShareSlider } from './share-slider';
import { PictureLayer } from './stage/picture-layer';
import type { OpenStory } from './use-open-story';

/** What stays on the screen while the words go by: the picture, the sliders on it, and the controls above all of it. */
export function HeldLayers({
  staging,
  opened: { laid, frame, motion, pageScroll },
  titleEnds,
  controls,
}: {
  readonly staging: Staging;
  readonly opened: OpenStory;
  /** How high above the ground the words of the cover end, or null when they stand beside the picture. */
  readonly titleEnds: number | null;
  readonly controls: ReactNode;
}) {
  const held = { at: 0, from: 0, travel: laid.page.end, scrolled: pageScroll.scrolled };
  return (
    <>
      <Pinned {...held} style={styles.picture}>
        <PictureLayer staging={staging} frame={frame} titleEnds={titleEnds} motion={motion} />
      </Pinned>
      <Pinned {...held} style={styles.sliders}>
        {[...laid.shares].map(([index, pair]) => (
          <ShareSlider key={index} pair={pair} index={index} frame={frame} motion={motion} />
        ))}
        <MissingPicture staging={staging} motion={motion} />
      </Pinned>
      {/* The controls lie in the page itself, so that a thumb or a wheel that starts on them moves the page too. */}
      <Pinned {...held} style={styles.controls}>
        <View pointerEvents="box-none" style={[styles.screen, { height: frame.height }]}>
          {controls}
        </View>
      </Pinned>
    </>
  );
}

const styles = StyleSheet.create({
  picture: { height: 0, zIndex: 2 },
  sliders: { height: 0, zIndex: 5 },
  controls: { height: 0, zIndex: 7 },
  screen: { position: 'absolute', top: 0, left: 0, right: 0 },
});
