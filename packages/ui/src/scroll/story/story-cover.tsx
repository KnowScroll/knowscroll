import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import type { Staging } from '@knowscroll/scroll-model/stage';
import { useDisplay } from '../../display/display';
import { StoryCoverRow, type StoryCoverRowProps } from './cover-row';
import { CoverWords, titleEndsAt } from './cover-words';
import { frameOf } from './frame';
import { MissingPicture } from './missing-picture';
import { createMotion } from './motion';
import { PictureLayer } from './stage/picture-layer';
import { tapProps } from './tap';
import { useClock } from './use-clock';
import { usePaleTop } from './use-pale-top';
import { useRoom } from './use-room';

export interface StoryCoverProps extends StoryCoverRowProps {
  readonly title: string;
  readonly dek: string;
  /** "3 min". */
  readonly foot: string;
  readonly picture: Staging;
  /** Something lies over it, or another screen: nothing moves. */
  readonly paused: boolean;
  readonly safeTop: number;
  /** Whether the picture is pale where the phone shows its clock over it. */
  readonly onPaleTop?: ((pale: boolean) => void) | undefined;
}

/**
 * The cover of a Scroll in the feed. It is the top of the Scroll itself, drawn by the same parts at the same place, so that opening it
 * changes nothing on the screen but the controls.
 */
export function StoryCover(props: StoryCoverProps) {
  const { title, dek, foot, picture, paused, safeTop, onPaleTop, open, next, previous } = props;
  const { reducedMotion, textScale } = useDisplay();
  const { room, measure } = useRoom();
  const frame = useMemo(() => frameOf(room.width, room.height), [room]);
  // The ground of the cover lies at a share of the height, so another height needs another motion.
  const motion = useMemo(() => createMotion(story.page.ground.cover * frame.height), [frame.height]);
  const page = useRef<HostInstance>(null);
  useClock(motion, page, !paused && !reducedMotion);
  const pale = usePaleTop(picture, frame)(0);
  useEffect(() => {
    onPaleTop?.(pale);
  }, [onPaleTop, pale]);
  const text = useMemo(() => ({ title, dek, foot }), [title, dek, foot]);
  return (
    <View ref={page} {...measure} testID="story-cover" style={styles.page}>
      <View {...tapProps(open.onPress)} style={styles.tap}>
        <PictureLayer staging={picture} frame={frame} titleEnds={titleEndsAt(text, frame, textScale)} motion={motion} />
        <CoverWords text={text} pale={pale} frame={frame} motion={motion} seen={!paused} />
      </View>
      <MissingPicture staging={picture} motion={motion} />
      <View style={[styles.row, { top: safeTop + story.controls.inset }]}>
        <StoryCoverRow open={open} next={next} previous={previous} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, overflow: 'hidden', backgroundColor: story.colour.ground },
  tap: { flex: 1, cursor: 'pointer' as const },
  row: { position: 'absolute', left: story.controls.inset, right: story.controls.inset },
});
