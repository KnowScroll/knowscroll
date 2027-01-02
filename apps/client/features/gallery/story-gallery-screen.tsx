import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { coverOf, readingMinutesOf, readScroll, type Scroll } from '@knowscroll/scroll-model';
import {
  DisplayProvider,
  StoryActions,
  StoryCover,
  StoryReader,
  StoryTopRow,
  type ReaderHandle,
  type StoryAction,
  type ScrollReadingObserver,
} from '@knowscroll/ui';
import homepage from '@knowscroll/scroll-model/fixtures/homepage.json';
import longest from '@knowscroll/scroll-model/fixtures/longest.json';
import manchester from '@knowscroll/scroll-model/fixtures/manchester.json';
import shortest from '@knowscroll/scroll-model/fixtures/shortest.json';
import watch from '@knowscroll/scroll-model/fixtures/watch.json';
import { useDocumentTitle } from '../../platform/document-title';
import { first, type Raw } from './gallery-params';

const stories: Readonly<Record<string, unknown>> = { manchester, homepage, watch, longest, shortest };

function storyOf(name: string | undefined): Scroll {
  const read = readScroll(stories[name ?? 'manchester'] ?? manchester);
  if (read.kind === 'invalid') throw new Error(`the story ${String(name)} is not a Scroll`);
  return read.scroll;
}

/** What the reader reported and which controls were used, for the browser checks. */
interface StoryGalleryRecord {
  readonly reading: { readonly id: string; readonly on: boolean; readonly at: number }[];
  readonly stops: (string | undefined)[];
  readonly pressed: string[];
  readonly jump: (id: string) => void;
}

/**
 * The reader of a Scroll over a test story (`/gallery-story`, gallery builds only). Query: `story` (manchester, homepage, watch,
 * longest, shortest), `stop` (open at that paragraph), `motion=reduce`, `scale` (text size, 1 to 2), `end=slot` (something of the
 * screen's own at the end), `next=none`, `view=cover` (its cover as the feed shows it).
 */
export function StoryGalleryScreen() {
  useDocumentTitle('Story gallery');
  const params: Raw = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const scroll = useMemo(() => storyOf(first(params.story)), [params.story]);
  const after = useMemo(() => storyOf(scroll.title === 'Oil' ? 'longest' : 'homepage'), [scroll]);
  const reader = useRef<ReaderHandle>(null);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [record] = useState<StoryGalleryRecord>(() => ({
    reading: [],
    stops: [],
    pressed: [],
    jump: (id) => reader.current?.jumpToStop(id),
  }));
  useEffect(() => {
    (globalThis as { __ksStory?: StoryGalleryRecord }).__ksStory = record;
  }, [record]);
  const observer = useMemo<ScrollReadingObserver>(
    () => ({
      onBlockVisibility: ({ blockId, visibleFraction, at }) =>
        record.reading.push({ id: blockId, on: visibleFraction === 1, at }),
      onActivity: () => undefined,
    }),
    [record],
  );
  const stopChanged = useCallback((id: string | undefined) => record.stops.push(id), [record]);
  const press = (name: string) => () => void record.pressed.push(name);
  const actions: readonly StoryAction[] = [
    { icon: 'like', label: 'Like', on: liked, onPress: () => setLiked((on) => !on) },
    { icon: 'save', label: 'Save', on: saved, onPress: () => setSaved((on) => !on) },
    { icon: 'share', label: 'Share', onPress: press('share') },
    { icon: 'ask', label: 'Ask', onPress: press('ask') },
    { icon: 'more', label: 'More', onPress: press('more') },
  ];
  const scale = Number(first(params.scale) ?? '1');
  const display = { textScale: scale, ...(first(params.motion) === 'reduce' ? { reducedMotion: true } : {}) };
  const foot = `${String(Math.max(1, Math.round(readingMinutesOf(scroll))))} min`;
  if (first(params.view) === 'cover')
    return (
      <DisplayProvider value={display}>
        <StoryCover
          title={scroll.title}
          dek={scroll.dek}
          foot={foot}
          picture={coverOf(scroll)}
          paused={false}
          safeTop={insets.top}
          open={{ word: 'Continue', label: `Continue ${scroll.title}`, onPress: press('open') }}
          next={{ label: 'Next cover', onPress: press('next') }}
          previous={{ label: 'Cover before', onPress: press('previous') }}
        />
      </DisplayProvider>
    );
  return (
    <DisplayProvider value={display}>
      <StoryReader
        key={scroll.assetId}
        scroll={scroll}
        foot={foot}
        observer={observer}
        paused={false}
        initialStopId={first(params.stop)}
        handleRef={reader}
        onStopChange={stopChanged}
        commands={{
          nextTopic: press('next-topic'),
          askAbout: (id, passage) => record.pressed.push(`ask ${id} ${passage}`),
        }}
        top={<StoryTopRow title={scroll.title} back={{ label: 'Back', onPress: press('back') }} />}
        actions={<StoryActions actions={actions} />}
        keepControls={false}
        next={
          first(params.next) === 'none' || first(params.end) === 'slot'
            ? undefined
            : { label: 'Next', title: after.title, picture: after.staging, onPress: press('next') }
        }
        endSlot={first(params.end) === 'slot' ? <View testID="end-slot" style={{ height: 180 }} /> : undefined}
        nextPart={{ label: 'Part 2', onPress: press('next part') }}
        onBack={press('back')}
        insets={insets}
      />
    </DisplayProvider>
  );
}
