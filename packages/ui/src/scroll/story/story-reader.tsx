import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import { swipePage } from '../../swipe/page-style';
import type { SwipeHandle } from '../../swipe/swipe-frame.types';
import { passageOf } from '../reader/passage';
import { ReaderFocus } from '../reader/reader-focus';
import { readerKeyOf, type ReaderKey } from '../reader/reader-keys';
import { ReaderSwipe } from '../reader/reader-swipe';
import { SelectionMenu } from '../reader/selection-menu';
import { pressKey } from './press-key';
import { StoryBody } from './story-body';
import type { StoryReaderProps } from './story-reader.types';
import { useOpenStory } from './use-open-story';
import { useReaderHandle, useTextVersion } from './use-reader-handle';
import { useStopReports } from './use-stop-reports';

/** The reader of a Scroll: one picture that stays while the words go by under it. `README.md` tells how the parts work together. */
export function StoryReader(props: StoryReaderProps) {
  const { scroll, paused, commands, next } = props;
  const opened = useOpenStory(props);
  const { pageScroll, start } = opened;
  const { scroller, goTo } = pageScroll;
  const { stopId, isPaleAt } = useStopReports(props, opened.frame, pageScroll.paragraph);

  const goOn = props.fromCover === true && start === 0;
  useEffect(() => {
    if (goOn) goTo(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens: `goTo` is another function after the page is laid again
  }, []);

  const textVersion = useTextVersion(props.startsWithTextVersion === true, props.onTextVersion);
  useReaderHandle(props.handleRef, scroll, stopId, goTo, textVersion);

  const swipe = useRef<SwipeHandle>(null);
  const onKey = (key: ReaderKey) =>
    pressKey(key, commands, pageScroll, { toggleTextVersion: textVersion.toggle, go: (way) => swipe.current?.go(way) });
  const askAbout = (id: string, selected: string) => {
    const passage = passageOf(selected);
    if (passage !== '') commands.askAbout?.(id, passage);
  };
  return (
    <View {...opened.measure} testID="story-reader" style={styles.page}>
      <ReaderSwipe
        itemKey={scroll.assetId}
        handle={swipe}
        paused={paused}
        onHint={start === 0 ? props.onHint : undefined}
        ways={{
          onwards: next && { ...next, peek: opened.end.peek },
          nextPart: props.nextPart,
          previousPart: props.previousPart,
          back: props.onBack,
        }}
      >
        <Animated.ScrollView
          ref={scroller}
          onScroll={pageScroll.onScroll}
          onScrollBeginDrag={pageScroll.taken}
          scrollEventThrottle={1}
          onContentSizeChange={pageScroll.onSettled}
          showsVerticalScrollIndicator={false}
          testID="story-page"
          style={[styles.scroller, swipePage]}
        >
          <ReaderFocus keyOf={readerKeyOf} onKey={onKey}>
            <StoryBody reader={props} opened={opened} paleCover={isPaleAt(0)} pictureWordsShown={textVersion.on} />
          </ReaderFocus>
        </Animated.ScrollView>
      </ReaderSwipe>
      <SelectionMenu onAsk={commands.askAbout === undefined ? undefined : askAbout} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, overflow: 'hidden', backgroundColor: story.colour.ground },
  scroller: { flex: 1, minHeight: 0 },
});
