import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type Animated, type LayoutChangeEvent } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import type { ScrollParagraph } from '@knowscroll/scroll-model';
import { dataSet } from '../../display/data-set';
import { longWordWrap } from '../../text/wrap';
import type { StoryFrame } from './frame';
import { evenLines, wellBroken } from './web-styles';
import { quoteLook, UNLIT } from './looks';
import type { Look, Motion } from './motion';
import { Moving } from './moving';
import { isPinned, roomOf, type PlacedRow } from './page';
import { Pinned } from './pinned';
import { storyStyle } from './story-type';
import { quotedWords, runsOf, type RowKind } from './story';
import type { RowSizes } from './row-sizes';
import type { MeasureRow } from './use-story-page';

export interface RowProps {
  readonly paragraph: ScrollParagraph;
  readonly index: number;
  readonly kind: RowKind;
  readonly placed: PlacedRow;
  /** The page ends in its room, so that room is as high as `pageOf` says and not as its words need. */
  readonly isLast: boolean;
  readonly sizes: RowSizes;
  readonly frame: StoryFrame;
  readonly motion: Motion;
  readonly scrolled: Animated.Value;
  /** What the picture above shows, for a reader who does not see it. They can be written on the page too. */
  readonly pictureWords: string | undefined;
  readonly pictureWordsShown: boolean;
  /** What the screen puts under a paragraph: a quick answer. */
  readonly foot: ReactNode;
  readonly onHeight: MeasureRow;
}

/**
 * The words of the picture come before the words of the paragraph, as the picture stands above them. They are not part of the Scroll's
 * own words.
 */
function PictureWords({
  words,
  shown,
  size,
}: {
  readonly words: string;
  readonly shown: boolean;
  readonly size: number;
}) {
  return (
    <Text
      allowFontScaling={false}
      testID={shown ? 'story-picture-words' : undefined}
      style={shown ? [storyStyle('by', size), wellBroken, styles.pictureWords] : styles.unseen}
    >
      {`Picture: ${words}. `}
    </Text>
  );
}

function ToldWords({
  paragraph,
  kind,
  sizes,
}: Pick<RowProps, 'kind' | 'sizes'> & { readonly paragraph: Extract<ScrollParagraph, { kind: 'told' }> }) {
  const type = kind === 'quote' ? 'told' : kind;
  const { colour } = story;
  const plain = { told: colour.words, short: colour.short, last: colour.strong }[type];
  return (
    <Text
      selectable
      allowFontScaling={false}
      style={[storyStyle(type, sizes.words), type === 'last' ? evenLines : wellBroken, longWordWrap, { color: plain }]}
    >
      {runsOf(paragraph.text, paragraph.strong).map(({ text, strong }, at) =>
        strong ? (
          <Text key={at} style={styles.strong}>
            {text}
          </Text>
        ) : (
          text
        ),
      )}
    </Text>
  );
}

/** Words that light up one after another. The words that wait are still there for the eye, a selection and a screen reader. */
function QuoteWords({
  paragraph,
  index,
  sizes,
  motion,
  still,
}: Pick<RowProps, 'index' | 'sizes' | 'motion'> & {
  readonly paragraph: Extract<ScrollParagraph, { kind: 'quote' }>;
  readonly still: boolean;
}) {
  const words = useMemo(() => quotedWords(paragraph.text), [paragraph.text]);
  const [lit, setLit] = useState(still ? words.length : 0);
  useEffect(() => {
    if (still) return undefined;
    return motion.follow((look) => setLit(quoteLook(look.position, index, words.length).lit));
  }, [motion, index, words, still]);
  const byAt = useCallback(
    (look: Look) => ({ opacity: still ? 1 : quoteLook(look.position, index, 1).byOpacity }),
    [index, still],
  );
  return (
    <>
      <Text selectable allowFontScaling={false} style={[storyStyle('quote', sizes.words), longWordWrap, styles.lit]}>
        {words.slice(0, lit).join('')}
        <Text style={styles.unlit}>{words.slice(lit).join('')}</Text>
      </Text>
      <Moving motion={motion} placeAt={byAt}>
        <Text selectable allowFontScaling={false} style={[storyStyle('by', sizes.by), longWordWrap, styles.by]}>
          {paragraph.by}
        </Text>
      </Moving>
    </>
  );
}

/** One paragraph in its room. Its words are what the reading record, a kept place, a shared moment and a question name. */
export function Row(props: RowProps) {
  const { paragraph, index, kind, placed, isLast, sizes, frame, motion, scrolled, pictureWords, foot, onHeight } =
    props;
  const pinned = isPinned(kind, frame.beside);
  const { least, around } = roomOf(kind, frame);
  const measured = useCallback(
    (event: LayoutChangeEvent) => onHeight(index, 'all', event.nativeEvent.layout.height),
    [index, onHeight],
  );
  const cardMeasured = useCallback(
    (event: LayoutChangeEvent) => onHeight(index, 'card', event.nativeEvent.layout.height),
    [index, onHeight],
  );
  const words = (
    <View onLayout={measured}>
      {pictureWords === undefined ? null : (
        <PictureWords words={pictureWords} shown={props.pictureWordsShown} size={sizes.by} />
      )}
      <View
        testID={`story-paragraph-${paragraph.id}`}
        {...dataSet({ ksStop: paragraph.id, ksKind: 'read', ksWords: kind })}
      >
        {paragraph.kind === 'quote' ? (
          <QuoteWords paragraph={paragraph} index={index} sizes={sizes} motion={motion} still={frame.beside} />
        ) : (
          <ToldWords paragraph={paragraph} kind={kind} sizes={sizes} />
        )}
      </View>
      {foot === null ? null : <View onLayout={cardMeasured}>{foot}</View>}
    </View>
  );
  const lookAt = useCallback(
    (look: Look) => {
      const { opacity, drop } = quoteLook(look.position, index, 1);
      return { opacity, y: drop };
    },
    [index],
  );
  const column = { width: frame.words.width, marginLeft: frame.words.left };
  if (pinned)
    return (
      <View style={[styles.row, styles.above, column, { height: placed.room }]}>
        <Pinned
          at={placed.wordsTop - placed.leave}
          from={placed.top}
          travel={placed.room - placed.height}
          scrolled={scrolled}
        >
          <Moving motion={motion} placeAt={lookAt}>
            {words}
          </Moving>
        </Pinned>
      </View>
    );
  if (isLast)
    return (
      <View style={[styles.row, column, { height: placed.room, paddingTop: placed.wordsTop - placed.top }]}>
        {words}
      </View>
    );
  return (
    <View style={[styles.row, styles.middle, column, { minHeight: least, paddingVertical: around }]}>{words}</View>
  );
}

const { colour, side } = story;
const styles = StyleSheet.create({
  // The picture lies over the paragraphs and under a quotation.
  row: { zIndex: 1, paddingLeft: side.left, paddingRight: side.right },
  above: { zIndex: 3 },
  middle: { justifyContent: 'center' },
  strong: { fontWeight: '700', color: colour.strong },
  lit: { color: colour.strong },
  unlit: { opacity: UNLIT },
  by: { color: colour.words, marginTop: 22 },
  pictureWords: { color: colour.words, opacity: 0.85, marginBottom: 12 },
  unseen: { position: 'absolute', width: 1, height: 1, overflow: 'hidden' },
});
