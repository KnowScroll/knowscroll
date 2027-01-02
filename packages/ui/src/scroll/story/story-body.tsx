import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useDisplay } from '../../display/display';
import { ControlsLayer } from './controls-layer';
import { CoverWords, titleEndsAt } from './cover-words';
import { HeldLayers } from './held-layers';
import { coverRoom } from './page';
import { StoryEnd } from './story-end';
import type { StoryReaderProps } from './story-reader.types';
import { StoryRows } from './story-rows';
import { tapProps } from './tap';
import type { OpenStory } from './use-open-story';

/** All that lies in the page that scrolls: the cover, the paragraphs, the end, and what is held in place over them. */
export function StoryBody({
  reader,
  opened,
  paleCover,
  pictureWordsShown,
}: {
  readonly reader: StoryReaderProps;
  readonly opened: OpenStory;
  /** The words of the cover stand on a pale sky. */
  readonly paleCover: boolean;
  readonly pictureWordsShown: boolean;
}) {
  const { scroll, foot, paused, insets, next, endSlot } = reader;
  const { frame, motion, pageScroll } = opened;
  const { paragraph, ended, shown, setShown } = pageScroll;
  const { textScale, reducedMotion: still } = useDisplay();
  const cover = useMemo(() => ({ title: scroll.title, dek: scroll.dek, foot }), [scroll, foot]);
  // When all of it has been read they are there without being asked for: they are all there is left to do.
  const controlsShown = shown || reader.keepControls || ended;
  const controls = (
    <ControlsLayer
      shown={controlsShown}
      still={still}
      top={reader.top}
      actions={reader.actions}
      insets={insets}
      frame={frame}
      motion={motion}
      onWanted={() => setShown(true)}
    />
  );
  return (
    <View {...tapProps(() => setShown(!controlsShown))}>
      <HeldLayers
        staging={scroll.staging}
        opened={opened}
        titleEnds={titleEndsAt(cover, frame, textScale)}
        controls={controls}
      />
      <View style={[styles.cover, { height: coverRoom(frame.height) }]}>
        <CoverWords text={cover} pale={paleCover} frame={frame} motion={motion} seen={!paused && paragraph === null} />
      </View>
      <StoryRows scroll={scroll} opened={opened} pictureWordsShown={pictureWordsShown} />
      <StoryEnd
        next={next}
        endSlot={endSlot}
        size={opened.end}
        reached={ended}
        frame={frame}
        safeBottom={insets.bottom}
        onTouch={pageScroll.touchCard}
      />
    </View>
  );
}

const styles = StyleSheet.create({ cover: { zIndex: 3 } });
