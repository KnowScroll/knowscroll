import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import type { Scroll } from '@knowscroll/scroll-model';
import { useDisplay } from '../../display/display';
import { swipePage } from '../../swipe/page-style';
import type { SwipeHandle } from '../../swipe/swipe-frame.types';
import { passageOf } from '../reader/passage';
import type { ReaderCommands, ReaderHandle } from '../reader/reader-commands';
import { ReaderFocus } from '../reader/reader-focus';
import { readerKeyOf, type ReaderKey } from '../reader/reader-keys';
import { ReaderSwipe } from '../reader/reader-swipe';
import type { NamedWay } from '../reader/reader-ways';
import { SelectionMenu } from '../reader/selection-menu';
import type { ScrollReadingObserver } from '../reading/observer';
import { ControlsLayer } from './controls-layer';
import { CoverWords, titleEndsAt } from './cover-words';
import { frameOf } from './frame';
import { MissingPicture } from './missing-picture';
import { createMotion } from './motion';
import type { NextStory } from './next-cover';
import { coverRoom } from './page';
import { Pinned } from './pinned';
import { pressKey } from './press-key';
import { Row } from './rows';
import { ShareSlider } from './share-slider';
import { PictureLayer } from './stage/picture-layer';
import { lateStage } from './stage/load-stage';
import { StoryEnd, useStoryEnd } from './story-end';
import { tapProps } from './tap';
import { useLate } from './use-late';
import { useClock } from './use-clock';
import { usePageScroll } from './use-page-scroll';
import { usePaleTop } from './use-pale-top';
import { useReaderHandle, useTextVersion } from './use-reader-handle';
import { useReadingReport } from './use-reading-report';
import { useRoom } from './use-room';
import { useStoryPage } from './use-story-page';

export interface StoryReaderProps {
  readonly scroll: Scroll;
  /** What the cover says under the picture: "3 min · Part 2 of 3". */
  readonly foot: string;
  readonly observer?: ScrollReadingObserver | undefined;
  /** Something lies over the Scroll, or another screen: reading time stops and nothing moves. */
  readonly paused: boolean;
  /** The paragraph to open at: a kept place, a shared moment. An id this Scroll does not have opens it at its cover. */
  readonly initialStopId?: string | undefined;
  /** Opened from its cover in the feed: it starts as that cover, and goes on to the first paragraph by itself. */
  readonly fromCover?: boolean | undefined;
  readonly handleRef?: Ref<ReaderHandle> | undefined;
  /** The paragraph being read has changed; `undefined` on the cover. */
  readonly onStopChange?: ((stopId: string | undefined) => void) | undefined;
  /** Whether the picture is pale now where the phone shows its clock over it. */
  readonly onPaleTop?: ((pale: boolean) => void) | undefined;
  readonly commands: ReaderCommands;
  /** The pictures are in words too from the start: this reader takes the place of one where the person had asked for it. */
  readonly startsWithTextVersion?: boolean | undefined;
  readonly onTextVersion?: ((on: boolean) => void) | undefined;
  /** The row at the top and the row at the foot. */
  readonly top: ReactNode;
  readonly actions: ReactNode;
  /** The reader has asked for controls that stay. */
  readonly keepControls: boolean;
  /** What comes after the last paragraph. */
  readonly next?: NextStory | undefined;
  /** What the screen itself puts at the end: "I've finished this part" in a thread. */
  readonly endSlot?: ReactNode;
  /** The Parts beside this one, for a swipe sideways and its keys. */
  readonly nextPart?: NamedWay | undefined;
  readonly previousPart?: NamedWay | undefined;
  /** Where a pull down past the very top goes. */
  readonly onBack?: (() => void) | undefined;
  /** Leans to the next Part once, for a person who has not seen it, and then calls this. */
  readonly onHint?: (() => void) | undefined;
  /** What the screen puts under a paragraph: a quick answer. */
  readonly stopFooter?: ((stopId: string) => ReactNode) | undefined;
  /** What the phone covers at the top and at the foot. */
  readonly insets: { readonly top: number; readonly bottom: number };
}

/** The reader of a Scroll: one picture that stays while the words go by under it. `README.md` tells how the parts work together. */
export function StoryReader(props: StoryReaderProps) {
  const { scroll, foot, paused, commands, next, endSlot, insets, keepControls, onStopChange, onPaleTop } = props;
  const { textScale, reducedMotion: still } = useDisplay();
  const { room, measure } = useRoom();
  const frame = useMemo(() => frameOf(room.width, room.height), [room]);
  const [motion] = useState(() => createMotion(story.page.ground.cover * room.height));
  const end = useStoryEnd({ next, endSlot }, frame, insets.bottom);
  const { stopFooter } = props;
  const feet = scroll.paragraphs.map(({ id }) => stopFooter?.(id) ?? null);
  const footedKey = feet.flatMap((under, index) => (under === null ? [] : [index])).join(',');
  const footed = useMemo(() => new Set(footedKey.split(',').filter(Boolean).map(Number)), [footedKey]);
  const laid = useStoryPage(scroll, frame, textScale, { safeBottom: insets.bottom, peek: end.peek }, footed);
  const [start] = useState(() => scroll.paragraphs.findIndex(({ id }) => id === props.initialStopId) + 1);
  const pageScroll = usePageScroll(motion, laid, { still, start, footed, endCard: end.card });
  const { scroller, paragraph, ended, shown, setShown, goTo } = pageScroll;
  useClock(motion, scroller, !paused && !still);

  const stopId = paragraph === null ? undefined : scroll.paragraphs[paragraph]?.id;
  useReadingReport(props.observer, paused, stopId);
  useEffect(() => {
    onStopChange?.(stopId);
  }, [onStopChange, stopId]);
  const isPaleAt = usePaleTop(scroll.staging, frame);
  const paleTop = isPaleAt(paragraph === null ? 0 : paragraph + 1);
  useEffect(() => {
    onPaleTop?.(paleTop);
  }, [onPaleTop, paleTop]);

  // When all of it has been read they are there without being asked for: they are all there is left to do.
  const there = shown || keepControls || ended;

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

  const stage = useLate(lateStage);
  const described = useMemo(() => stage?.describeStaging(scroll.staging), [stage, scroll.staging]);
  const cover = useMemo(() => ({ title: scroll.title, dek: scroll.dek, foot }), [scroll, foot]);
  const { page, kinds, sizes, shares, onHeight } = laid;
  return (
    <View {...measure} testID="story-reader" style={styles.page}>
      <ReaderSwipe
        itemKey={scroll.assetId}
        handle={swipe}
        paused={paused}
        onHint={start === 0 ? props.onHint : undefined}
        ways={{
          onwards: next && { ...next, peek: end.peek },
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
            <View {...tapProps(() => setShown(!there))}>
              <Pinned at={0} from={0} travel={page.end} scrolled={pageScroll.scrolled} style={styles.picture}>
                <PictureLayer
                  staging={scroll.staging}
                  frame={frame}
                  titleEnds={titleEndsAt(cover, frame, textScale)}
                  motion={motion}
                />
              </Pinned>
              <Pinned at={0} from={0} travel={page.end} scrolled={pageScroll.scrolled} style={styles.sliders}>
                {[...shares].map(([index, pair]) => (
                  <ShareSlider key={index} pair={pair} index={index} frame={frame} motion={motion} />
                ))}
                <MissingPicture staging={scroll.staging} motion={motion} />
              </Pinned>
              {/* The controls lie in the page itself, so that a thumb or a wheel that starts on them moves the page too. */}
              <Pinned at={0} from={0} travel={page.end} scrolled={pageScroll.scrolled} style={styles.controls}>
                <View pointerEvents="box-none" style={[styles.screen, { height: frame.height }]}>
                  <ControlsLayer
                    shown={there}
                    still={still}
                    top={props.top}
                    actions={props.actions}
                    insets={insets}
                    frame={frame}
                    motion={motion}
                    onWanted={() => setShown(true)}
                  />
                </View>
              </Pinned>
              <View style={[styles.cover, { height: coverRoom(frame.height) }]}>
                <CoverWords
                  text={cover}
                  pale={isPaleAt(0)}
                  frame={frame}
                  motion={motion}
                  seen={!paused && paragraph === null}
                />
              </View>
              {scroll.paragraphs.map((each, index) => {
                const placed = page.rows[index];
                const kind = kinds[index];
                const size = sizes[index];
                if (placed === undefined || kind === undefined || size === undefined) return null;
                return (
                  <Row
                    key={each.id}
                    paragraph={each}
                    index={index}
                    kind={kind}
                    placed={placed}
                    isLast={index === scroll.paragraphs.length - 1}
                    sizes={size}
                    frame={frame}
                    motion={motion}
                    scrolled={pageScroll.scrolled}
                    pictureWords={described?.[each.id]}
                    pictureWordsShown={textVersion.on}
                    foot={feet[index] ?? null}
                    onHeight={onHeight}
                  />
                );
              })}
              <StoryEnd
                next={next}
                endSlot={endSlot}
                size={end}
                reached={ended}
                frame={frame}
                safeBottom={insets.bottom}
                onTouch={pageScroll.touchCard}
              />
            </View>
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
  picture: { height: 0, zIndex: 2 },
  sliders: { height: 0, zIndex: 5 },
  controls: { height: 0, zIndex: 7 },
  screen: { position: 'absolute', top: 0, left: 0, right: 0 },
  cover: { zIndex: 3 },
});
