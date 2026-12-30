import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { Staging } from '@knowscroll/scroll-model/stage';
import type { StoryFrame } from '../frame';
import type { Motion } from '../motion';
import { useLate } from '../use-late';
import { lateStage } from './load-stage';
import type { PictureView } from './view';

/**
 * A phone has no canvas, and a new SVG costs much more than a new canvas frame. So the picture is written again only when the reader has
 * moved this far, at most this often, and the small motion that never stops is left out.
 */
const STEP = 1 / 16;
const WAIT_MS = 90;

const stepped = (view: PictureView): PictureView => ({
  position: Math.round(view.position / STEP) * STEP,
  share: Math.round(view.share * 8) / 8,
  ground: Math.round(view.ground),
  time: 0,
});
const same = (one: PictureView, other: PictureView): boolean =>
  one.position === other.position && one.share === other.share && one.ground === other.ground;

/** Native: the drawn picture as one SVG. */
export function PictureLayer({
  staging,
  frame,
  titleEnds,
  motion,
}: {
  readonly staging: Staging;
  readonly frame: StoryFrame;
  /** How high above the ground of the cover its words end; null when they stand beside the picture. */
  readonly titleEnds: number | null;
  readonly motion: Motion;
}) {
  const module = useLate(lateStage);
  const stage = useMemo(() => module?.createSvgStage(staging), [module, staging]);
  const [view, setView] = useState(() => stepped(motion.now()));
  useEffect(() => {
    // Nothing of this motion is shown yet: what is on the screen may be from the one before, for a page of another height.
    let shown: PictureView | undefined;
    let wanted = stepped(motion.now());
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      timer = undefined;
      if (shown !== undefined && same(shown, wanted)) return;
      const next = wanted;
      shown = next;
      setView((now) => (same(now, next) ? now : next));
      timer = setTimeout(show, WAIT_MS);
    };
    const leave = motion.follow((look) => {
      wanted = stepped(look);
      if (timer === undefined) show();
    });
    return () => {
      leave();
      clearTimeout(timer);
    };
  }, [motion]);

  const { width, unit, inset } = frame.picture;
  const xml = useMemo(
    () => stage?.write(view, { unit, height: frame.height, titleEnds }) ?? null,
    [stage, view, unit, frame.height, titleEnds],
  );
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      testID="story-picture"
      style={[styles.layer, { width, height: frame.height }]}
    >
      {xml === null ? null : (
        <SvgXml xml={xml} width={width - 2 * inset} height={frame.height} style={{ left: inset }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ layer: { position: 'absolute', left: 0, top: 0 } });
