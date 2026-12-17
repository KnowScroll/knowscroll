import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type HostInstance } from 'react-native';
import {
  callBandWords,
  callClosedWords,
  callCountWords,
  callPartLabel,
  callUpdateWords,
  callWaitWords,
} from '@knowscroll/client-core';
import type { ThreadCall } from '@knowscroll/contracts';
import { radius, spacing, target, universe } from '@knowscroll/design-tokens';
import {
  Banner,
  CardButton,
  Icon,
  lightTick,
  PopIn,
  printedSurface,
  Text,
  useFocusOnMount,
  useFocusRing,
  Wipe,
  type IconName,
} from '@knowscroll/ui';
import { PickAnswer, ShownAnswer, StillAnswer } from './call-options';

type Of<Stage extends ThreadCall['stage']> = Extract<ThreadCall, { stage: Stage }>;

const BAND = 36;
/** The round under the ×. */
const CROSS = 26;

export interface CallCardProps {
  readonly call: ThreadCall;
  /** Its answers are in, and show only when the person asks (D-389). */
  readonly covered?: boolean;
  /** Every person in the thread shows where they are, so "everyone" is who is waited for. */
  readonly everyone: boolean;
  readonly picked: number | undefined;
  readonly onPick: (option: number) => void;
  /** Why the last lock was not kept. */
  readonly notice?: 'paused' | 'failed' | 'changed' | undefined;
  readonly locking?: boolean;
  readonly onLock: () => void;
  /** Puts it away: the chip on the part's row brings it back. */
  readonly onAway: () => void;
  /** Shows the answers of a covered call. */
  readonly onShow: () => void;
  /** There is no room for it: it is only its top line, which opens it. */
  readonly folded?: boolean;
  readonly onOpen?: () => void;
  /** The answers are new here: they come with their motion. */
  readonly arrives?: boolean;
}

/** Why the card could not keep the person's pick, in their words. */
function LockNotice({ reason }: { readonly reason: 'paused' | 'failed' | 'changed' }) {
  if (reason === 'changed')
    return (
      <Banner
        kind="info"
        lead="This call changed."
        message="The question was updated while you were choosing, so nothing was locked. Read it again and choose."
        testID="call-notice"
      />
    );
  return reason === 'paused' ? (
    <Banner
      kind="recordingPaused"
      lead="Recording is paused."
      message="A call here is saved for your thread, so it needs recording on. Turn it on in Privacy to lock it in."
      testID="call-notice"
    />
  ) : (
    <Banner kind="error" lead="Couldn’t lock it in." message="Nothing was saved. Try again." testID="call-notice" />
  );
}

const Foot = ({ words, testID }: { readonly words: string; readonly testID?: string }) => (
  <Text variant="meta" color={universe.ink2} testID={testID}>
    {words}
  </Text>
);

/** The call can be made: the answers to pick from, and Lock it in. */
function OpenBody({
  call,
  everyone,
  picked,
  locking = false,
  onPick,
  onLock,
}: CallCardProps & { readonly call: Of<'open'> }) {
  return (
    <>
      <View role="radiogroup" accessibilityLabel={call.prompt} style={styles.answers}>
        {call.options.map((text, option) => (
          <PickAnswer
            key={option}
            option={option}
            text={text}
            checked={picked === option}
            disabled={locking}
            onPick={() => onPick(option)}
            onEnter={onLock}
          />
        ))}
      </View>
      <View style={styles.lock}>
        <CardButton
          kind="main"
          small
          label="Lock it in"
          busy={locking}
          busyLabel="Locking"
          disabled={picked === undefined}
          onPress={onLock}
          testID="call-lock"
        />
        <View style={styles.hint}>
          <Foot words={picked === undefined ? 'Pick one first.' : 'You can change it until you lock it.'} />
        </View>
      </View>
      {/* It stays when an answer is picked: nothing moves under the finger while the person chooses. */}
      <Foot words={`${callWaitWords(call, everyone)} Answers stay hidden until then.`} />
    </>
  );
}

/** The person's own answer, how many have called, and what it waits for. Who called is never said before the reveal. */
function LockedBody({
  call,
  covered,
  everyone,
  onShow,
  justLocked,
}: Pick<CallCardProps, 'covered' | 'everyone' | 'onShow'> & {
  readonly call: Of<'locked' | 'revealed'>;
  /** It was locked a moment ago, here. */
  readonly justLocked: boolean;
}) {
  const own = useRef<HostInstance>(null);
  // The button that had the focus is gone. A screen reader says the person's call.
  useFocusOnMount(own, justLocked);
  useEffect(() => {
    if (justLocked) lightTick();
  }, [justLocked]);
  return (
    <>
      <View ref={own} tabIndex={-1} role="list" accessibilityLabel="Your call" style={styles.answers}>
        <StillAnswer option={call.option} text={call.options[call.option] ?? ''} yours />
      </View>
      {covered === true ? (
        <>
          <Foot words={`The answers are in. They tell what happens in Part ${String(call.part)}.`} />
          <View style={styles.show}>
            <CardButton small label="Show the answers" onPress={onShow} testID="call-show" />
          </View>
        </>
      ) : (
        <>
          <View style={styles.count}>
            <View style={styles.dots} aria-hidden>
              {Array.from({ length: call.of }, (_one, n) => (
                <View key={n} style={[styles.dot, n < call.called ? styles.dotOn : null]} />
              ))}
            </View>
            <View style={styles.hint}>
              <Text variant="uiS" color={universe.ink} testID="call-count">
                {callCountWords(call)}
              </Text>
            </View>
          </View>
          <Foot words={callWaitWords(call, everyone)} />
        </>
      )}
    </>
  );
}

function RevealedBody({ call, arrives }: { readonly call: Of<'revealed'>; readonly arrives: boolean }) {
  const of = (option: number) => call.picks.filter((pick) => pick.option === option);
  return (
    <>
      <View role="list" accessibilityLabel="Answers and who called each" style={styles.answers}>
        {call.options.map((text, option) => (
          <ShownAnswer
            key={option}
            option={option}
            text={text}
            right={option === call.answer}
            twist={option === call.option && !call.right}
            picks={of(option)}
            before={call.picks.filter((pick) => pick.option < option).length}
            arrives={arrives}
          />
        ))}
      </View>
      {call.twist === undefined ? null : <Foot words={call.twist} testID="call-twist" />}
      <Foot words={call.explain} testID="call-explain" />
      {call.guessSource === undefined ? null : (
        // The Scroll's own note, worded as the reader words it: authored and reviewed, never counted from anyone's pick.
        <Foot words={`The common guess. Source: ${call.guessSource}.`} testID="call-common-guess" />
      )}
    </>
  );
}

function ClosedBody({ call }: { readonly call: Of<'closed'> }) {
  return (
    <>
      <View role="list" accessibilityLabel={call.prompt} style={styles.answers}>
        {call.options.map((text, option) => (
          <StillAnswer key={option} option={option} text={text} yours={false} />
        ))}
      </View>
      <Text variant="meta" color={universe.ink} testID="call-closed">
        {callClosedWords(call)}
      </Text>
    </>
  );
}

const bandOf = (call: ThreadCall, covered: boolean): { icon: IconName; colour: string } => {
  if (covered || call.stage === 'locked') return { icon: 'lock', colour: universe.focus };
  if (call.stage === 'revealed')
    return call.right ? { icon: 'check', colour: universe.fresh } : { icon: 'eye', colour: universe.paper2 };
  return { icon: 'callIt', colour: call.stage === 'closed' ? universe.paper2 : universe.focus };
};

/**
 * "Call it" (D-512): a guess everybody in the thread makes before a part, and nobody sees before all are done with it. It
 * is in one of five states, and each draws only what it may show: the contract doesn't carry a pick or an answer before the
 * reveal (D-155). Keys 1 to 3 pick, Enter locks.
 */
export function CallCard(props: CallCardProps) {
  const { call, covered = false, picked, onPick, notice, locking = false, onLock, onAway, onShow } = props;
  const { folded = false, onOpen, arrives = false } = props;
  const focus = useFocusRing('onLight');
  const open = call.stage === 'open';
  /** The stage it was in before this one, here: what changed while it stood there moves, and what was so already does not. */
  const [was, setWas] = useState({ stage: call.stage, before: undefined as ThreadCall['stage'] | undefined });
  if (was.stage !== call.stage) setWas({ stage: call.stage, before: was.stage });
  /** The person locked it here, and not on another device. */
  const [sent, setSent] = useState(false);
  const lock = () => {
    if (picked === undefined || locking) return;
    setSent(true);
    onLock();
  };
  // The button that is pressed goes: the line that opens the card, and Show the answers. Its focus goes to the card.
  const region = useRef<HostInstance>(null);
  const [gone, setGone] = useState(0);
  useFocusOnMount(region, gone);
  const andGoes = (act: (() => void) | undefined) => () => {
    setGone(gone + 1);
    act?.();
  };
  const onKeyDown = (event: { nativeEvent?: { key?: string }; key?: string }) => {
    const key = event.nativeEvent?.key ?? event.key;
    const digit = key === undefined ? Number.NaN : Number.parseInt(key, 10);
    if (digit >= 1 && digit <= call.options.length) onPick(digit - 1);
    else if (key === 'Enter') lock();
  };
  const { icon, colour } = bandOf(call, covered);
  const revealed = call.stage === 'revealed' && !covered;
  const words = callBandWords(call, covered);
  const line = (
    <>
      <PopIn key={icon} arrives={was.before !== undefined || (revealed && arrives)}>
        <Icon name={icon} size={16} color={universe.ink} />
      </PopIn>
      <View style={styles.bandWords}>
        <Text variant="monoXs" color={universe.ink}>
          {words.toUpperCase()}
        </Text>
      </View>
    </>
  );
  return (
    <View
      ref={region}
      tabIndex={-1}
      role="region"
      aria-label={`Call it, ${callPartLabel(call)}`}
      {...(open && !folded ? { onKeyDown } : null)}
      style={styles.card}
      testID="call-card"
      // Paper in both looks, so the words on it keep their ink (#666).
      {...printedSurface()}
    >
      <View style={[styles.band, { backgroundColor: revealed ? universe.focus : colour }]}>
        {revealed ? <Wipe color={colour} arrives={arrives} testID="call-wipe" /> : null}
        {folded ? (
          <Pressable
            {...focus.props}
            role="button"
            aria-expanded={false}
            accessibilityLabel={`${words}. Open the call`}
            onPress={andGoes(onOpen)}
            style={[styles.line, styles.opens, focus.style]}
            testID="call-open"
          >
            {line}
          </Pressable>
        ) : (
          <View style={styles.line}>{line}</View>
        )}
      </View>
      {folded ? null : (
        <View style={styles.body}>
          <Text variant="cardTitle" heading={3} color={universe.ink} testID="call-prompt">
            {call.prompt}
          </Text>
          {call.stage === 'open' ? <OpenBody {...props} call={call} onLock={lock} /> : null}
          {call.stage === 'locked' || (call.stage === 'revealed' && covered) ? (
            <LockedBody {...props} call={call} onShow={andGoes(onShow)} justLocked={sent && was.before === 'open'} />
          ) : null}
          {call.stage === 'revealed' && !covered ? <RevealedBody call={call} arrives={arrives} /> : null}
          {call.stage === 'closed' ? <ClosedBody call={call} /> : null}
          {call.updated === undefined ? null : <Foot words={callUpdateWords(call) ?? ''} testID="call-updated" />}
          {/* A lock that was kept may have lost only its answer: then this would not be true. */}
          {notice === undefined || !open ? null : <LockNotice reason={notice} />}
        </View>
      )}
      <AwayButton middle={folded} onPress={onAway} />
    </View>
  );
}

/** A small round ×, with a full touch around it that reaches a little into the card. `middle`: there is no card under it. */
function AwayButton({ middle, onPress }: { readonly middle: boolean; readonly onPress: () => void }) {
  const focus = useFocusRing('onLight');
  return (
    <Pressable
      {...focus.props}
      role="button"
      accessibilityLabel="Put the call away"
      onPress={onPress}
      style={[styles.away, middle ? styles.middle : null, focus.style]}
      testID="call-away"
    >
      <View style={styles.cross} testID="call-away-cross">
        <Icon name="close" size={14} color={universe.ink} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: universe.paper },
  band: { minHeight: BAND, justifyContent: 'center' },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    minHeight: BAND,
    paddingVertical: spacing[2],
    paddingLeft: spacing[4],
    paddingRight: target.minimum,
  },
  opens: { minHeight: target.minimum },
  bandWords: { flex: 1 },
  away: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: target.minimum,
    height: target.minimum,
    alignItems: 'center',
    paddingTop: (BAND - CROSS) / 2,
  },
  middle: { bottom: 0, height: 'auto', justifyContent: 'center', paddingTop: 0 },
  cross: {
    width: CROSS,
    height: CROSS,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(21,48,42,0.12)',
  },
  body: { gap: spacing[3], paddingHorizontal: spacing[4], paddingTop: spacing['3.5'], paddingBottom: spacing[4] },
  answers: { gap: 7 },
  lock: { flexDirection: 'row', alignItems: 'center', gap: spacing['2.5'] },
  hint: { flex: 1 },
  show: { alignSelf: 'flex-start' },
  count: { flexDirection: 'row', alignItems: 'center', gap: spacing['2.5'] },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  dot: { width: 10, height: 10, borderRadius: radius.pill, borderWidth: 1.5, borderColor: universe.ink },
  dotOn: { backgroundColor: universe.ink },
});
