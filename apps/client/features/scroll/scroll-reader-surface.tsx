import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { content, layout, spacing } from '@knowscroll/design-tokens';
import {
  BottomSheet,
  QuickAnswerCard,
  ReaderDock,
  ReaderTopBar,
  FolioReader,
  readingModelOfV2,
  readingModelOfV3,
  Text,
  useDisplay,
  type ReaderHandle,
  type ReaderView,
} from '@knowscroll/ui';
import { QUICK_ANSWER_LABEL, QUICK_ANSWER_QUESTION_MAX } from '@knowscroll/contracts';
import type { FeedbackTarget } from '@knowscroll/client-core';
import { useMadeToOrder } from '../../providers/made-to-order';
import { usePartsHint } from '../encounter/use-parts-hint';
import { FeedbackSheetBody } from '../feedback/feedback-sheet';
import { SCROLL_DOCUMENT_V3_SCHEMA_VERSION } from '@knowscroll/scroll-model';
import { ShareSheetBody } from '../sharing/share-sheet-body';
import { challengeCallOf } from '../sharing/challenge-call';
import { ChallengeSheet } from '../sharing/challenge-sheet';
import { ShareStopSheet } from '../threads/share-stop-sheet';
import { MoreSheetBody } from './more-sheet';
import { reportTargetOf } from './report-target';
import { whyNoMomentAt } from './scroll-moment';
import { isEssay, isScrollV2, isStory, type OpenedEssay } from './scroll-session';
import { StorySurface } from './story-surface';
import type { ScrollReaderSurfaceProps } from './reader-surface-props';
import { assignRef } from './assign-ref';
import { quickAnswerViewOf } from './quick-answer-copy';
import { useReadingNow } from './reading-now';
import { useQuickAnswers } from './use-quick-answers';

/**
 * Folio's reader for a v2 or v3 Scroll, wherever it is shown (the Explore encounter, the direct `/scroll/<id>` route and a
 * thread): its top bar, the essay, its dock (Like, Share, Save, •••, the next Part) and the ••• sheet, with the room a
 * screen keeps for the status bar and the tab bar. The screen supplies the moves (Like, Save, Ask), because those differ
 * by screen; Share is the reader's own: a moment, or the whole Scroll. On a
 * tablet or desktop the essay is a centred column wide enough to set a held figure beside the text (D-425).
 *
 * A v3 Scroll's beats are what a v2 Scroll's stops are to the moves that name a place: a Quick answer, Share a moment, Ask
 * and the anchor of a report all name the beat on screen. A call is a v2 field, and a v3 Scroll has none (decision I1), so Challenge is not offered for it, nor is the Ask puzzle, and no empty button stands where
 * they would be.
 */
function EssaySurface({
  scroll,
  observer,
  paused,
  initialStopId,
  handleRef,
  onStopChange,
  moves,
  partLabel,
  moreBody,
  headerNote,
  endSlot,
  arrival,
  momentThread,
  topInset,
  bottomInset,
}: ScrollReaderSurfaceProps & { readonly scroll: OpenedEssay }) {
  useReadingNow(paused !== true);
  // Ask from here makes a Scroll for the person's question: a way in is drawn only while the API says that is on (D-436). The
  // Ask row, the A and ? keys and "Make it a full Scroll" all go with it, and the ••• sheet closes up without a gap.
  const madeToOrder = useMadeToOrder();
  const askMove = madeToOrder ? moves.ask : undefined;
  const makeScrollMove = madeToOrder ? moves.makeScroll : undefined;
  const [moreOpen, setMoreOpen] = useState(false);
  const [challenging, setChallenging] = useState(false);
  // Share a moment (D-292): the stop on screen when the person opened More, shared as a snippet.
  const [momentStop, setMomentStop] = useState<string | undefined>();
  const [sharingMoment, setSharingMoment] = useState(false);
  // The whole Scroll, when the screen has no share sheet of its own (a thread's reader).
  const [sharingScroll, setSharingScroll] = useState(false);
  const [reporting, setReporting] = useState<FeedbackTarget>();
  const [smallPrintOpen, setSmallPrintOpen] = useState(false);
  // What the reader showed when ••• opened, so the rows can say which words and pictures they would switch.
  // The stop on screen now, so the dock's Share says at once whether it can share it (a call cannot be a moment).
  const [stopNow, setStopNow] = useState<string | undefined>(initialStopId);
  const stopChanged = useCallback(
    (stopId: string | undefined) => {
      setStopNow(stopId);
      onStopChange?.(stopId);
    },
    [onStopChange],
  );
  const [readerView, setReaderView] = useState<ReaderView | undefined>();
  // Quick answers on this Scroll: asked from the selection menu, drawn under the stop, never part of the Scroll (D-253).
  const quick = useQuickAnswers(scroll);
  // The reader's own handle is kept here too, because the ••• menu switches the stop on screen to its plainer words.
  const reader = useRef<ReaderHandle | null>(null);
  const readerRef = useCallback(
    (instance: ReaderHandle | null) => {
      reader.current = instance;
      assignRef(handleRef, instance);
    },
    [handleRef],
  );
  const { breakpoint } = useDisplay();
  const onHint = usePartsHint();
  const { document } = scroll;
  // The Scroll as a v2 one, where a move needs its calls; a v3 Scroll has none.
  const withCalls = isScrollV2(scroll) ? scroll : undefined;
  const canChallenge = withCalls !== undefined && challengeCallOf(withCalls.document) !== undefined;
  const noMoment = whyNoMomentAt(scroll, stopNow);
  const model = useMemo(
    () =>
      document.schemaVersion === SCROLL_DOCUMENT_V3_SCHEMA_VERSION
        ? readingModelOfV3(document)
        : readingModelOfV2(document),
    [document],
  );
  const limits = model.end.smallPrint;
  const openMoment = () => {
    setMomentStop(reader.current?.capture()?.stopId);
    setSharingMoment(true);
  };
  const openReport = () => setReporting(reportTargetOf(scroll, reader.current?.capture()?.stopId));
  // Share (D-429): the stop on screen as a moment where it can be one, otherwise the whole Scroll; never a dead button.
  const shareWhole = moves.shareScroll ?? (() => setSharingScroll(true));
  const openMore = () => {
    setReaderView(reader.current?.view());
    setMoreOpen(true);
  };
  return (
    <View style={styles.page}>
      <View style={[styles.column, breakpoint === 'compact' ? null : styles.wide]}>
        <FolioReader
          model={model}
          pictureStyle={scroll.pictureStyle}
          livePictures={scroll.livePictures}
          observer={observer}
          paused={
            paused === true ||
            moreOpen ||
            challenging ||
            sharingMoment ||
            sharingScroll ||
            smallPrintOpen ||
            reporting !== undefined
          }
          initialStopId={initialStopId}
          handleRef={readerRef}
          onStopChange={stopChanged}
          nextPart={moves.nextPart}
          previousPart={moves.previous}
          arrival={arrival}
          onDone={moves.done}
          onBack={moves.back ?? moves.done}
          onHint={onHint}
          endSlot={endSlot}
          commands={{
            universe: moves.universe,
            ask: askMove,
            format: moves.format,
            wayOn: moves.nextPart?.onPress,
            previousPart: moves.previousPart,
            nextTopic: moves.nextTopic,
            challenge: canChallenge ? () => setChallenging(true) : undefined,
            like: moves.like?.onPress,
            save: moves.save?.onPress,
            shareMoment: openMoment,
            smallPrint: limits === undefined ? undefined : () => setSmallPrintOpen(true),
            report: openReport,
            askAbout:
              quick === undefined ? undefined : (stopId, passage) => void quick.session.ask({ stopId, passage }),
          }}
          stopFooter={(stopId) => {
            const card = quick?.snapshot.cards[stopId];
            if (quick === undefined || card === undefined) return null;
            return (
              <QuickAnswerCard
                view={quickAnswerViewOf(card, makeScrollMove !== undefined)}
                label={card.phase === 'answered' ? card.label : QUICK_ANSWER_LABEL}
                followUpMax={QUICK_ANSWER_QUESTION_MAX}
                onMakeScroll={() =>
                  makeScrollMove?.(stopId, card.passage, card.phase === 'answered' ? card.question : undefined)
                }
                onReport={() => {
                  if (card.phase !== 'answered') return;
                  setReporting(reportTargetOf(scroll, stopId, card.id));
                }}
                onFollowUp={(question) => void quick.session.ask({ stopId, passage: card.passage, question })}
                onClose={() => quick.session.dismiss(stopId)}
              />
            );
          }}
          header={
            <View style={{ paddingTop: topInset }}>
              <ReaderTopBar
                title={document.title}
                kicker={document.kicker}
                partLabel={partLabel}
                formatSwitch={moves.formatSwitch}
                onUniverse={moves.universe}
                onBack={moves.back}
                onNextTopic={moves.nextTopic}
              />
              {headerNote}
            </View>
          }
          dock={
            <View style={{ paddingBottom: bottomInset }}>
              <ReaderDock
                like={
                  moves.like === undefined
                    ? undefined
                    : { on: moves.like.liked, busy: moves.like.busy, onPress: moves.like.onPress }
                }
                share={
                  noMoment === undefined
                    ? { onPress: openMoment, what: 'moment' }
                    : { onPress: shareWhole, what: 'scroll' }
                }
                save={
                  moves.save === undefined
                    ? undefined
                    : { on: moves.save.saved, busy: moves.save.busy, onPress: moves.save.onPress }
                }
                onMore={openMore}
                nextPart={moves.nextPart}
              />
            </View>
          }
        />
      </View>
      <BottomSheet visible={moreOpen} title="More" onClose={() => setMoreOpen(false)}>
        <MoreSheetBody
          onClose={() => setMoreOpen(false)}
          input={{
            ask: askMove,
            canChallenge,
            hasPlainerWords: true,
            hasSmallPrint: limits !== undefined,
            view: readerView,
            act: {
              challenge: () => setChallenging(true),
              toggleTextVersion: () => void reader.current?.toggleTextVersion(),
              toggleSimpler: () => void reader.current?.toggleSimpler(),
              smallPrint: () => setSmallPrintOpen(true),
              report: openReport,
            },
          }}
        >
          {moreBody?.(() => setMoreOpen(false))}
        </MoreSheetBody>
      </BottomSheet>
      <BottomSheet visible={smallPrintOpen} title="Small print" onClose={() => setSmallPrintOpen(false)}>
        {limits === undefined ? null : (
          <View style={styles.smallPrint} testID="more-small-print">
            <Text variant="label" color={content.ink2} heading={3}>
              {limits.title}
            </Text>
            <Text variant="bodyS">{limits.text}</Text>
          </View>
        )}
      </BottomSheet>
      <BottomSheet visible={sharingMoment} title="Share a moment" onClose={() => setSharingMoment(false)}>
        <ShareStopSheet
          scroll={scroll}
          stopId={momentStop}
          thread={momentThread}
          onClose={() => setSharingMoment(false)}
        />
      </BottomSheet>
      <BottomSheet visible={sharingScroll} title="Share" onClose={() => setSharingScroll(false)}>
        <ShareSheetBody
          target={{ assetId: scroll.assetId, assetRevision: scroll.assetRevision }}
          title={document.title}
          kind="scroll"
          onClose={() => setSharingScroll(false)}
        />
      </BottomSheet>
      <BottomSheet visible={reporting !== undefined} title="Report" onClose={() => setReporting(undefined)}>
        {reporting === undefined ? null : (
          <FeedbackSheetBody target={reporting} start="content_error" onClose={() => setReporting(undefined)} />
        )}
      </BottomSheet>
      <BottomSheet visible={challenging} title="Challenge a friend" onClose={() => setChallenging(false)}>
        {withCalls === undefined ? null : <ChallengeSheet scroll={withCalls} onClose={() => setChallenging(false)} />}
      </BottomSheet>
    </View>
  );
}

/** The reader for an opened Scroll: a story with its pictures, or the essay of a Scroll written before that. */
export function ScrollReaderSurface({ scroll, ...rest }: ScrollReaderSurfaceProps) {
  if (isStory(scroll)) return <StorySurface {...rest} scroll={scroll} />;
  return isEssay(scroll) ? <EssaySurface {...rest} scroll={scroll} /> : null;
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, backgroundColor: content.paper, alignItems: 'center' },
  column: { flex: 1, minHeight: 0, width: '100%' },
  // The text keeps the reading measure and a held figure sits beside it, so the column needs room for both.
  wide: { maxWidth: Math.round(layout.measureDesktop * 1.7) + 2 * layout.gutter + spacing[8] },
  smallPrint: { gap: spacing[2] },
});
