import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import type { Scroll } from '@knowscroll/scroll-model';
import { useDisplay } from '../../display/display';
import { swipePage } from '../../swipe/page-style';
import type { SwipeHandle } from '../../swipe/swipe-frame.types';
import { folioKeyOf, type FolioKey } from '../folio/folio-keys';
import type { UnitReadingObserver } from '../reading/types';
import { passageOf } from '../reader/passage';
import type { ReaderCommands, ReaderHandle } from '../reader/reader-commands';
import { ReaderFocus } from '../reader/reader-focus';
import { ReaderSwipe, type NamedWay } from '../reader/reader-swipe';
import { SelectionMenu } from '../reader/selection-menu';
import { ControlsLayer } from './controls-layer';
import { CoverWords } from './cover-words';
import { frameOf } from './frame';
import { createMotion } from './motion';
import { NextCover, type NextStory } from './next-cover';
import { coverRoom } from './page';
import { Pinned } from './pinned';
import { pressKey } from './press-key';
import { Row } from './rows';
import { ShareSlider } from './share-slider';
import { PictureLayer } from './stage/picture-layer';
import { lateStage } from './stage/load-stage';
import { tapProps } from './tap';
import { useLate } from './use-late';
import { useClock } from './use-clock';
import { usePageScroll } from './use-page-scroll';
import { useReadingReport } from './use-reading-report';
import { useRoom } from './use-room';
import { useStoryPage } from './use-story-page';

export interface StoryReaderProps {
  readonly scroll: Scroll;
  /** What the cover says under the picture: "3 min · Part 2 of 3". */
  readonly foot: string;
  readonly observer?: UnitReadingObserver | undefined;
  /** Something lies over the Scroll, or another screen: reading time stops and nothing moves. */
  readonly paused: boolean;
  /** The paragraph to open at: a kept place, a shared moment. An id this Scroll does not have opens it at its cover. */
  readonly initialStopId?: string | undefined;
  /** Opened from its cover in the feed: it starts as that cover, and goes on to the first paragraph by itself. */
  readonly fromCover?: boolean | undefined;
  readonly handleRef?: Ref<ReaderHandle> | undefined;
  /** The paragraph being read has changed; `undefined` on the cover. */
  readonly onStopChange?: ((stopId: string | undefined) => void) | undefined;
  readonly commands: ReaderCommands;
  /** The row at the top and the row at the foot. */
  readonly top: ReactNode;
  readonly actions: ReactNode;
  /** The controls came or went: whatever else lies over the page (the tab bar) goes with them. */
  readonly onControls?: ((shown: boolean) => void) | undefined;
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
  /** What the screen puts under a paragraph: a quick answer. */
  readonly stopFooter?: ((stopId: string) => ReactNode) | undefined;
  /** What the phone covers at the top and at the foot. */
  readonly insets: { readonly top: number; readonly bottom: number };
}

/** The reader of a Scroll: one picture that stays while the words go by under it. `README.md` tells how the parts work together. */
export function StoryReader(props: StoryReaderProps) {
  const { scroll, foot, paused, commands, next, endSlot, insets, keepControls, onControls, onStopChange } = props;
  const { textScale, reducedMotion: still } = useDisplay();
  const { room, measure } = useRoom();
  const frame = useMemo(() => frameOf(room.width, room.height), [room]);
  const [motion] = useState(() => createMotion(story.page.ground.cover * room.height));
  const something = next !== undefined || (endSlot !== undefined && endSlot !== null);
  const peek = something ? story.next.peek + insets.bottom : 0;
  const laid = useStoryPage(scroll, frame, textScale, { safeBottom: insets.bottom, peek });
  const [start] = useState(() => scroll.paragraphs.findIndex(({ id }) => id === props.initialStopId) + 1);
  const pageScroll = usePageScroll(motion, laid, { still, start });
  const { scroller, paragraph, ended, shown, setShown, goTo } = pageScroll;
  useClock(motion, scroller, !paused && !still);

  const stopId = paragraph === null ? undefined : scroll.paragraphs[paragraph]?.id;
  useReadingReport(props.observer, paused, stopId);
  useEffect(() => {
    onStopChange?.(stopId);
  }, [onStopChange, stopId]);

  const there = shown || keepControls;
  useEffect(() => {
    onControls?.(there);
  }, [onControls, there]);

  const goOn = props.fromCover === true && start === 0;
  useEffect(() => {
    if (goOn) goTo(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens: `goTo` is another function after the page is laid again
  }, []);

  const [textVersion, setTextVersion] = useState(false);
  const toggleTextVersion = useCallback(() => setTextVersion((now) => !now), []);
  useImperativeHandle(
    props.handleRef,
    () => ({
      // On the cover the first paragraph is the nearest place that has a name.
      capture: () => ({ stopId: stopId ?? scroll.paragraphs[0]?.id ?? '' }),
      jumpToStop: (id) => {
        const index = scroll.paragraphs.findIndex((each) => each.id === id);
        if (index >= 0) goTo(index + 1);
      },
      toggleSimpler: () => false,
      toggleTextVersion: () => {
        toggleTextVersion();
        return true;
      },
      view: () => ({ simplerStopId: undefined, simplerOn: false, hasTextVersion: true, textVersionOn: textVersion }),
    }),
    [scroll, stopId, goTo, textVersion, toggleTextVersion],
  );

  const swipe = useRef<SwipeHandle>(null);
  const onKey = (key: FolioKey) =>
    pressKey(key, commands, pageScroll, { toggleTextVersion, go: (way) => swipe.current?.go(way) });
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
      <ReaderFocus keyOf={folioKeyOf} onKey={onKey}>
        <ReaderSwipe
          itemKey={scroll.assetId}
          handle={swipe}
          paused={paused}
          ways={{ onwards: next, nextPart: props.nextPart, previousPart: props.previousPart, back: props.onBack }}
        >
          <Animated.ScrollView
            ref={scroller}
            onScroll={pageScroll.onScroll}
            scrollEventThrottle={1}
            onContentSizeChange={pageScroll.onSettled}
            showsVerticalScrollIndicator={false}
            testID="story-page"
            style={[styles.scroller, swipePage]}
          >
            <View {...tapProps(() => setShown(!there))}>
              <Pinned at={0} from={0} travel={page.end} scrolled={pageScroll.scrolled} style={styles.picture}>
                <PictureLayer staging={scroll.staging} frame={frame} motion={motion} />
              </Pinned>
              <Pinned at={0} from={0} travel={page.end} scrolled={pageScroll.scrolled} style={styles.sliders}>
                {[...shares].map(([index, pair]) => (
                  <ShareSlider key={index} pair={pair} index={index} frame={frame} motion={motion} />
                ))}
              </Pinned>
              <View style={[styles.cover, { height: coverRoom(frame.height) }]}>
                <CoverWords text={cover} picture={scroll.staging} frame={frame} motion={motion} />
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
                    sizes={size}
                    frame={frame}
                    motion={motion}
                    scrolled={pageScroll.scrolled}
                    pictureWords={described?.[each.id]}
                    pictureWordsShown={textVersion}
                    foot={props.stopFooter?.(each.id) ?? null}
                    onHeight={onHeight}
                  />
                );
              })}
              {next === undefined ? null : <NextCover next={next} frame={frame} height={peek} />}
              {next === undefined && something ? (
                <View style={[styles.end, { minHeight: peek, paddingBottom: insets.bottom }]}>{endSlot}</View>
              ) : null}
            </View>
          </Animated.ScrollView>
        </ReaderSwipe>
      </ReaderFocus>
      <ControlsLayer
        shown={there}
        // At the end the row at the foot is there without being asked for: it is all there is left to do.
        ended={ended}
        still={still}
        top={props.top}
        actions={props.actions}
        insets={insets}
        frame={frame}
        motion={motion}
        onWanted={() => setShown(true)}
      />
      <SelectionMenu onAsk={commands.askAbout === undefined ? undefined : askAbout} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, overflow: 'hidden', backgroundColor: story.colour.ground },
  scroller: { flex: 1, minHeight: 0 },
  picture: { height: 0, zIndex: 2 },
  sliders: { height: 0, zIndex: 5 },
  cover: { zIndex: 3 },
  end: { zIndex: 4, backgroundColor: story.colour.ground, paddingHorizontal: story.side.left },
});
