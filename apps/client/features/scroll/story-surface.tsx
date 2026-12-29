import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BottomSheet,
  QuickAnswerCard,
  StoryActions,
  StoryReader,
  StoryTopRow,
  type NextStory,
  type ReaderHandle,
  type ReaderView,
  type StoryAction,
} from '@knowscroll/ui';
import { QUICK_ANSWER_LABEL, QUICK_ANSWER_QUESTION_MAX } from '@knowscroll/contracts';
import type { FeedbackTarget } from '@knowscroll/client-core';
import { readingMinutesOf } from '@knowscroll/scroll-model';
import { useDevicePreferences } from '../../providers/device-preferences';
import { useMadeToOrder } from '../../providers/made-to-order';
import { usePartsHint } from '../encounter/use-parts-hint';
import { FeedbackSheetBody } from '../feedback/feedback-sheet';
import { ShareSheetBody } from '../sharing/share-sheet-body';
import { ShareStopSheet } from '../threads/share-stop-sheet';
import { assignRef } from './assign-ref';
import { MoreSheetBody } from './more-sheet';
import { quickAnswerViewOf } from './quick-answer-copy';
import type { ReaderMoves, ScrollReaderSurfaceProps } from './reader-surface-props';
import { useReadingNow } from './reading-now';
import { reportTargetOf } from './report-target';
import { whyNoMomentAt } from './scroll-moment';
import type { OpenedStory } from './scroll-session';
import { arrivalFoot, PLACE_GONE, storyFoot } from './story-foot';
import { useQuickAnswers } from './use-quick-answers';

type Sheet = 'more' | 'moment' | 'share';

/** What comes after the last paragraph: the next Part, or whatever the screen has next. */
function nextOf(moves: ReaderMoves): NextStory | undefined {
  if (moves.nextPart !== undefined) return { ...moves.nextPart, label: `Next: ${moves.nextPart.label}` };
  if (moves.nextCover !== undefined) return { ...moves.nextCover, label: 'Next' };
  return moves.nextTopic === undefined
    ? undefined
    : { label: 'Next', title: 'Something new', onPress: moves.nextTopic };
}

/** The row at the foot, with what this screen offers. */
function SurfaceActions({
  moves,
  share,
  ask,
  more,
}: {
  readonly moves: ReaderMoves;
  readonly share: () => void;
  readonly ask: (() => void) | undefined;
  readonly more: () => void;
}) {
  const { like, save } = moves;
  const actions: (StoryAction | undefined)[] = [
    like && { icon: 'like', label: 'Like', on: like.liked, busy: like.busy, onPress: like.onPress },
    save && { icon: 'save', label: 'Save', on: save.saved, busy: save.busy, onPress: save.onPress },
    { icon: 'share', label: 'Share', onPress: share },
    ask && { icon: 'ask', label: 'Ask', spoken: 'Ask about this', onPress: ask },
    { icon: 'more', label: 'More', onPress: more },
  ];
  return <StoryActions actions={actions.filter((action) => action !== undefined)} />;
}

/**
 * The reader of a `scroll-document.v4`, wherever one is opened: Explore, its own address and a thread. It fills the screen. The sheets
 * and the moves are the ones the older readers have, so a screen wires them once.
 */
export function StorySurface(props: ScrollReaderSurfaceProps & { readonly scroll: OpenedStory }) {
  const { scroll, moves, partLabel, arrival, handleRef, onStopChange } = props;
  const { document } = scroll;
  const insets = useSafeAreaInsets();
  const { preferences } = useDevicePreferences();
  useReadingNow(props.paused !== true);
  const onHint = usePartsHint();
  // A way into a Scroll made for one person is drawn only while the API says that those are made (D-436).
  const madeToOrder = useMadeToOrder();
  const ask = madeToOrder ? moves.ask : undefined;
  const makeScroll = madeToOrder ? moves.makeScroll : undefined;

  const [sheet, setSheet] = useState<Sheet | undefined>();
  const close = useCallback(() => setSheet(undefined), []);
  const [momentAt, setMomentAt] = useState<string | undefined>();
  const [reporting, setReporting] = useState<FeedbackTarget>();
  const [view, setView] = useState<ReaderView | undefined>();
  const quick = useQuickAnswers(scroll);
  const reader = useRef<ReaderHandle | null>(null);
  const readerRef = useCallback(
    (instance: ReaderHandle | null) => {
      reader.current = instance;
      assignRef(handleRef, instance);
    },
    [handleRef],
  );
  const [paragraph, setParagraph] = useState<string | undefined>();
  const paragraphChanged = useCallback(
    (id: string | undefined) => {
      setParagraph(id);
      onStopChange?.(id);
    },
    [onStopChange],
  );

  const shareMoment = () => {
    setMomentAt(paragraph);
    setSheet('moment');
  };
  const shareScroll = moves.shareScroll ?? (() => setSheet('share'));
  // On the cover there is no paragraph to share, so Share means the whole Scroll there.
  const share = whyNoMomentAt(scroll, paragraph) === undefined ? shareMoment : shareScroll;
  const report = () => setReporting(reportTargetOf(scroll, paragraph));
  const more = () => {
    setView(reader.current?.view());
    setSheet('more');
  };
  const minutes = useMemo(() => readingMinutesOf(document), [document]);
  const back = moves.back ?? moves.done ?? moves.universe;

  const answerUnder = (id: string) => {
    const card = quick?.snapshot.cards[id];
    if (quick === undefined || card === undefined) return null;
    const answered = card.phase === 'answered' ? card : undefined;
    return (
      <View style={styles.answer}>
        <QuickAnswerCard
          view={quickAnswerViewOf(card, makeScroll !== undefined)}
          label={answered?.label ?? QUICK_ANSWER_LABEL}
          followUpMax={QUICK_ANSWER_QUESTION_MAX}
          onMakeScroll={() => makeScroll?.(id, card.passage, answered?.question)}
          onReport={() => {
            if (answered !== undefined) setReporting(reportTargetOf(scroll, id, answered.id));
          }}
          onFollowUp={(question) => void quick.session.ask({ stopId: id, passage: card.passage, question })}
          onClose={() => quick.session.dismiss(id)}
        />
      </View>
    );
  };

  return (
    <View style={styles.page}>
      <StoryReader
        scroll={document}
        foot={
          arrival === undefined
            ? storyFoot(minutes, props.placeGone === true ? PLACE_GONE : partLabel)
            : arrivalFoot(arrival)
        }
        observer={props.observer}
        paused={props.paused === true || sheet !== undefined || reporting !== undefined}
        initialStopId={props.initialStopId}
        fromCover={props.fromCover}
        handleRef={readerRef}
        onStopChange={paragraphChanged}
        keepControls={preferences.keepControls}
        commands={{
          universe: moves.universe,
          ask,
          format: moves.format,
          wayOn: moves.nextPart?.onPress,
          previousPart: moves.previousPart,
          nextTopic: moves.nextTopic,
          like: moves.like?.onPress,
          save: moves.save?.onPress,
          shareMoment: share,
          report,
          askAbout: quick && ((stopId, passage) => void quick.session.ask({ stopId, passage })),
        }}
        top={
          <StoryTopRow title={document.title} back={{ label: moves.backLabel ?? 'Back', onPress: back }}>
            {moves.formatSwitch}
          </StoryTopRow>
        }
        actions={<SurfaceActions moves={moves} share={share} ask={ask} more={more} />}
        next={props.endSlot === undefined ? nextOf(moves) : undefined}
        endSlot={props.endSlot}
        nextPart={moves.nextPart}
        previousPart={moves.previous}
        onBack={back}
        onHint={onHint}
        stopFooter={answerUnder}
        insets={insets}
      />
      <BottomSheet visible={sheet === 'more'} title="More" onClose={close}>
        <MoreSheetBody
          onClose={close}
          input={{
            ask,
            canChallenge: false,
            hasPlainerWords: false,
            hasSmallPrint: false,
            view,
            act: {
              challenge: () => undefined,
              toggleTextVersion: () => void reader.current?.toggleTextVersion(),
              toggleSimpler: () => undefined,
              smallPrint: () => undefined,
              report,
            },
          }}
        >
          {props.moreBody?.(close)}
        </MoreSheetBody>
      </BottomSheet>
      <BottomSheet visible={sheet === 'moment'} title="Share a moment" onClose={close}>
        <ShareStopSheet scroll={scroll} stopId={momentAt} thread={props.momentThread} onClose={close} />
      </BottomSheet>
      <BottomSheet visible={sheet === 'share'} title="Share" onClose={close}>
        <ShareSheetBody
          target={{ assetId: scroll.assetId, assetRevision: scroll.assetRevision }}
          title={document.title}
          kind="scroll"
          onClose={close}
        />
      </BottomSheet>
      <BottomSheet visible={reporting !== undefined} title="Report" onClose={() => setReporting(undefined)}>
        {reporting === undefined ? null : (
          <FeedbackSheetBody target={reporting} start="content_error" onClose={() => setReporting(undefined)} />
        )}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, width: '100%' },
  answer: { marginTop: 18 },
});
