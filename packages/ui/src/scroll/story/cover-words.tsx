import { useCallback, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import type { Staging } from '@knowscroll/scroll-model/stage';
import { useDisplay } from '../../display/display';
import { headingSemantics } from '../../display/semantics';
import { longWordWrap } from '../../text/wrap';
import { textWidth, type StoryFrame } from './frame';
import { coverOpacity } from './looks';
import type { Look, Motion } from './motion';
import { Moving } from './moving';
import { ease } from './numbers';
import { storyStyle } from './story-type';
import { lateStage } from './stage/load-stage';
import { useLate } from './use-late';
import { fittingSize, holdLastWords, linesOf, sizeAt } from './type-size';
import { evenLines, wellBroken } from './web-styles';

/** What the cover of a Scroll says. The feed and the reader show the same cover, so that opening one changes nothing on the screen. */
export interface CoverText {
  readonly title: string;
  readonly dek: string;
  /** "3 min", and what else is known: "3 min · Part 2 of 3". */
  readonly foot: string;
}

/** The title keeps out of the drawing: the tallest things reach this high above the ground, in units of the picture (the same as THINGS_HEIGHT of the scroll-model's layout). A big number comes only when the title has gone. */
const THINGS_HEIGHT = 286;

const LEAST_WIDTH_SIZE = 46;
const WIDTH_SHARE = 0.146;
/** Beside the picture the words of the cover take at most this share of the height. */
const BESIDE_SHARE = 0.7;

/** The words end this far under the last line that was counted. */
const UNDER_WORDS = 6;

/** How high above the ground of the cover its words end, in units of the picture. Null when they stand beside it. */
export function titleEndsAt(text: CoverText, frame: StoryFrame, textScale: number): number | null {
  if (frame.beside) return null;
  const { cover, page, type } = story;
  const { width, dekSize, dekWidth, title, titleSize } = coverSizes(text, frame, textScale);
  const words =
    linesOf(title, 'title', titleSize, width) * titleSize * type.title.line +
    cover.dekGap +
    linesOf(text.dek, 'dek', dekSize, dekWidth) * dekSize * type.dek.line +
    footHeightAt(textScale);
  return Math.max(0, (page.ground.cover * frame.height - cover.top - words - UNDER_WORDS) / frame.picture.unit);
}

/** A drop runs down beside the minutes, again and again: the page goes on below. With still pictures it is not there. */
const DROP_SECONDS = 1.9;
const LINE_OF_DROP = 24;
const dropAt = ({ time }: Look) => ({
  opacity: time === 0 ? 0 : 1,
  y: -10 + 36 * ease(0, 0.7, (time % DROP_SECONDS) / DROP_SECONDS),
});

const footHeightAt = (textScale: number): number =>
  story.cover.footGap + Math.max(LINE_OF_DROP, sizeAt('minutes', textScale) * story.type.minutes.line);

/** The sizes of a cover. The title is as large as the sky above the drawing allows, and a long dek gives way before the words touch it. */
export function coverSizes({ title, dek }: Pick<CoverText, 'title' | 'dek'>, frame: StoryFrame, textScale: number) {
  const { cover, page, type } = story;
  const width = frame.beside
    ? textWidth(frame)
    : Math.min(frame.width, frame.words.width * 1.4) - cover.left - cover.right;
  const sky = page.ground.cover * frame.height - THINGS_HEIGHT * frame.picture.unit - cover.top;
  const footHeight = footHeightAt(textScale);
  const room = (frame.beside ? BESIDE_SHARE * frame.height : sky) - cover.dekGap - footHeight;
  const most = Math.min(type.title.size, Math.max(LEAST_WIDTH_SIZE, WIDTH_SHARE * frame.width));
  const held = holdLastWords(title, 'title', width, cover.leastTitle);
  const sizesWith = (dekSize: number) => {
    const dekWidth = Math.min(width, cover.dekMeasure * dekSize);
    const height = room - linesOf(dek, 'dek', dekSize, dekWidth) * dekSize * type.dek.line;
    const titleSize = fittingSize(held, 'title', { width, height }, cover.leastTitle, most);
    const fits = linesOf(held, 'title', titleSize, width) * titleSize * type.title.line <= height;
    return { width, dekSize, dekWidth, title: held, titleSize, fits };
  };
  let sizes = sizesWith(sizeAt('dek', textScale));
  while (!sizes.fits && sizes.dekSize - 1 >= cover.leastDek) sizes = sizesWith(sizes.dekSize - 1);
  return sizes;
}

export function CoverWords({
  text,
  picture,
  frame,
  motion,
}: {
  readonly text: CoverText;
  readonly picture: Staging;
  readonly frame: StoryFrame;
  readonly motion: Motion;
}) {
  const { textScale } = useDisplay();
  const stage = useLate(lateStage);
  const pale = useMemo(() => !frame.beside && stage?.isPaleCover(picture) === true, [stage, picture, frame.beside]);
  const { width, dekSize, dekWidth, title, titleSize } = coverSizes(text, frame, textScale);
  const wordsAt = useCallback((look: Look) => ({ opacity: coverOpacity(look.position) }), []);
  const { cover, colour } = story;
  const soft = pale ? colour.dekOnPale : colour.dek;
  const left = frame.beside ? frame.words.left + story.side.left : cover.left;
  const place = frame.beside
    ? { left, width, top: 0, height: frame.height, justifyContent: 'center' as const }
    : { left, width, top: cover.top };
  return (
    <Moving motion={motion} placeAt={wordsAt} pointerEvents="box-none" style={[styles.words, place]}>
      <Text
        {...headingSemantics(1)}
        allowFontScaling={false}
        testID="story-title"
        style={[
          storyStyle('title', titleSize),
          evenLines,
          longWordWrap,
          { color: pale ? colour.titleOnPale : colour.strong },
        ]}
      >
        {title}
      </Text>
      <Text
        allowFontScaling={false}
        testID="story-dek"
        style={[storyStyle('dek', dekSize), wellBroken, { color: soft, maxWidth: dekWidth, marginTop: cover.dekGap }]}
      >
        {text.dek}
      </Text>
      <View style={styles.foot}>
        <Text
          allowFontScaling={false}
          testID="story-foot"
          style={[storyStyle('minutes', sizeAt('minutes', textScale)), { color: soft }]}
        >
          {text.foot}
        </Text>
        <View style={styles.line}>
          <Moving
            motion={motion}
            placeAt={dropAt}
            style={[styles.drop, { backgroundColor: pale ? soft : colour.mark }]}
          />
        </View>
      </View>
    </Moving>
  );
}

const styles = StyleSheet.create({
  words: { position: 'absolute' },
  foot: { marginTop: story.cover.footGap, flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { width: 2, height: LINE_OF_DROP, overflow: 'hidden' },
  drop: { width: 2, height: 10, borderRadius: 2 },
});
