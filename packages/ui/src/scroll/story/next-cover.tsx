import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import type { Staging } from '@knowscroll/scroll-model/stage';
import { useDisplay } from '../../display/display';
import { useFocusRing } from '../../display/focus-ring';
import type { DrawnNeighbour } from '../../swipe/swipe-frame.types';
import { evenLines } from './web-styles';
import { textWidth, type StoryFrame } from './frame';
import { createMotion } from './motion';
import { PictureLayer } from './stage/picture-layer';
import { lateStage } from './stage/load-stage';
import { useLate } from './use-late';
import { storyStyle } from './story-type';
import { fittingSize, holdLastWords, sizeAt } from './type-size';

/** What comes after the last paragraph: the next Part of a series, or another story. */
export interface NextStory {
  /** "Next", or "Next: Part 2 of 3". */
  readonly label: string;
  readonly title: string;
  /** Its first picture. Not known for every next Part. */
  readonly picture?: Staging | undefined;
  /** The whole cover, for the finger that pulls it up. Without it a panel with the title comes up. */
  readonly beside?: DrawnNeighbour | undefined;
  readonly onPress: () => void;
}

const LEAST_TITLE = 20;

/** The edge of the next cover, seen under the last paragraph. A press, or a pull past the end, goes on to it. */
export function NextCover({
  next,
  reached,
  frame,
  height,
}: {
  readonly next: NextStory;
  /** The Scroll has been read to its end. Before that the Tab key would jump over all that is left of it. */
  readonly reached: boolean;
  readonly frame: StoryFrame;
  readonly height: number;
}) {
  const { textScale } = useDisplay();
  const focus = useFocusRing('onDark');
  const stage = useLate(lateStage);
  const [motion] = useState(() => createMotion(story.page.ground.cover * frame.height));
  const pale = useMemo(
    () => !frame.beside && next.picture !== undefined && stage?.isPaleCover(next.picture) === true,
    [stage, next.picture, frame.beside],
  );
  const { top, titleTop, peek } = story.next;
  // Where the cover itself has its words beside its picture, its edge has them there too: over such a wide drawing they would lie on it.
  const left = frame.beside ? frame.words.left + story.side.left : story.next.left;
  const width = frame.beside ? textWidth(frame) : frame.width - 2 * left;
  const title = holdLastWords(next.title, 'nextTitle', width, LEAST_TITLE);
  const label = sizeAt('nextLabel', textScale);
  const titleAt = titleTop + (label - story.type.nextLabel.size);
  const size = fittingSize(
    title,
    'nextTitle',
    { width, height: peek - titleAt },
    LEAST_TITLE,
    story.type.nextTitle.size,
  );
  const colour = pale ? story.colour.titleOnPale : story.colour.strong;
  const titleEnds = frame.beside ? null : (story.page.ground.cover * frame.height - peek) / frame.picture.unit;
  return (
    <Pressable
      {...focus.props}
      role="button"
      tabIndex={reached ? 0 : -1}
      testID="story-next"
      accessibilityLabel={`${next.label}. ${next.title}`}
      onPress={next.onPress}
      style={[styles.cover, { height }, focus.style]}
    >
      {next.picture === undefined ? null : (
        <PictureLayer staging={next.picture} frame={frame} titleEnds={titleEnds} motion={motion} />
      )}
      <Text
        allowFontScaling={false}
        style={[storyStyle('nextLabel', label), styles.words, { left, top, color: colour }]}
      >
        {next.label}
      </Text>
      <View style={[styles.words, { left, width, top: titleAt }]}>
        <Text
          allowFontScaling={false}
          testID="story-next-title"
          style={[storyStyle('nextTitle', size), evenLines, { color: colour }]}
        >
          {title}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cover: { zIndex: 4, overflow: 'hidden', backgroundColor: story.colour.control },
  words: { position: 'absolute' },
});
