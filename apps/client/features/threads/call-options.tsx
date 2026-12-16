import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { joinNames, optionLetter } from '@knowscroll/client-core';
import type { ThreadCallPick } from '@knowscroll/contracts';
import { radius, spacing, talkMotion, universe } from '@knowscroll/design-tokens';
import { FadeIn, Icon, PopIn, Text, useDisplay, useFocusRing } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';

const FACE = 22;
const CHECK = 18;
/** Between one face landing on its answer and the next. */
const FACE_AFTER = 70;

const looks = {
  plain: { ring: 'rgba(21,48,42,0.25)', width: 1.5, fill: 'transparent', letter: universe.paper2, ink: universe.ink },
  /** The one the person picked, or locked. */
  pick: { ring: universe.cobalt, width: 2, fill: 'rgba(44,70,232,0.06)', letter: universe.cobalt, ink: universe.paper },
  right: { ring: '#0C8F6E', width: 2, fill: 'rgba(20,199,155,0.12)', letter: '#0B7A5E', ink: universe.paper },
  /** The person's own answer when it was another one. Ink, never red: it is a twist and not a loss. */
  mine: { ring: universe.ink, width: 2, fill: 'transparent', letter: universe.paper2, ink: universe.ink },
} as const;
type Look = keyof typeof looks;

const Ring = ({ look }: { readonly look: Look }) => (
  <View
    style={[
      styles.over,
      styles.round,
      { borderColor: looks[look].ring, borderWidth: looks[look].width, backgroundColor: looks[look].fill },
    ]}
  />
);

/** What every answer of a call looks like: its letter, its words, and what stands behind them. */
function Answer({
  option,
  text,
  look,
  quiet = false,
  children,
}: {
  readonly option: number;
  readonly text: string;
  readonly look: Look;
  readonly quiet?: boolean;
  readonly children?: ReactNode;
}) {
  return (
    <>
      <View style={[styles.letter, { backgroundColor: looks[look].letter }]} aria-hidden>
        <Text variant="monoXs" color={quiet ? universe.ink2 : looks[look].ink}>
          {optionLetter(option)}
        </Text>
      </View>
      <View style={styles.words} aria-hidden>
        <Text variant="bodyS" color={quiet ? universe.ink2 : universe.ink}>
          {text}
        </Text>
      </View>
      {children}
    </>
  );
}

/** An answer the person may still pick: a radio in a group, picked by a press or by its number key. */
export function PickAnswer({
  option,
  text,
  checked,
  disabled,
  onPick,
  onEnter,
}: {
  readonly option: number;
  readonly text: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onPick: () => void;
  /** Enter on the answer that is picked already locks it. A press handler takes Enter before the card sees it. */
  readonly onEnter: () => void;
}) {
  const focus = useFocusRing('onLight');
  return (
    <Pressable
      {...focus.props}
      role="radio"
      aria-checked={checked}
      aria-disabled={disabled}
      accessibilityLabel={`Option ${optionLetter(option)}. ${text}`}
      disabled={disabled}
      onPress={onPick}
      onKeyDown={(event: { nativeEvent?: { key?: string } }) => {
        if (event.nativeEvent?.key === 'Enter' && checked) onEnter();
      }}
      style={[styles.answer, styles.round, focus.style]}
      testID={`call-option-${String(option)}`}
    >
      <Ring look="plain" />
      <FadeIn show={checked} style={styles.over}>
        <Ring look="pick" />
      </FadeIn>
      <Answer option={option} text={text} look={checked ? 'pick' : 'plain'}>
        {/* Its room is there before it: the words never break anew under the finger. */}
        <View style={styles.check}>
          <PopIn show={checked}>
            <Icon name="check" size={CHECK} color={universe.ink} />
          </PopIn>
        </View>
      </Answer>
    </Pressable>
  );
}

/** An answer that can't be pressed: the one the person locked, or any of a call that can't be made now. */
export function StillAnswer({
  option,
  text,
  yours,
}: {
  readonly option: number;
  readonly text: string;
  readonly yours: boolean;
}) {
  return (
    <View
      role="listitem"
      accessibilityLabel={`Option ${optionLetter(option)}. ${text}.${yours ? ' Your call.' : ''}`}
      style={styles.answer}
      testID={`call-option-${String(option)}`}
    >
      <Ring look={yours ? 'pick' : 'plain'} />
      <Answer option={option} text={text} look={yours ? 'pick' : 'plain'} quiet={!yours}>
        {yours ? (
          <Text variant="uiS" color={universe.cobalt} aria-hidden>
            Your call
          </Text>
        ) : null}
      </Answer>
    </View>
  );
}

/** Who picked an answer, for a screen reader: "Called by you and Ravi." Nothing when nobody did. */
function calledBy(picks: readonly ThreadCallPick[]): string | undefined {
  const names = picks.map((pick) => (pick.you ? 'you' : pick.person.displayName));
  return names.length === 0 ? undefined : `Called by ${joinNames(names)}.`;
}

/**
 * An answer after the reveal: the faces of who picked it, a check on the right one, and a tag on the person's own when it was
 * another. `arrives`: the reveal is new here, so once its top line has wiped over, the faces land one after another.
 */
export function ShownAnswer({
  option,
  text,
  right,
  twist,
  picks,
  before,
  arrives,
}: {
  readonly option: number;
  readonly text: string;
  readonly right: boolean;
  /** The person picked it, and it was not the right one. */
  readonly twist: boolean;
  /** Who picked it. */
  readonly picks: readonly ThreadCallPick[];
  /** How many faces land on the answers above it. */
  readonly before: number;
  readonly arrives: boolean;
}) {
  const { reducedMotion } = useDisplay();
  const after = arrives && !reducedMotion ? talkMotion.travel.duration : 0;
  const label = [
    `Option ${optionLetter(option)}. ${text}.`,
    right ? 'Right answer.' : undefined,
    twist ? 'Your call: a plot twist.' : undefined,
    calledBy(picks),
  ];
  return (
    <View
      role="listitem"
      accessibilityLabel={label.filter(Boolean).join(' ')}
      style={styles.answer}
      testID={`call-revealed-${String(option)}`}
    >
      <Ring look={right ? 'right' : twist ? 'mine' : 'plain'} />
      <Answer option={option} text={text} look={right ? 'right' : twist ? 'mine' : 'plain'}>
        {twist ? (
          <PopIn arrives={arrives} delay={after} style={styles.twist} testID="call-twist-tag">
            <Text variant="monoXs" color={universe.paper} aria-hidden>
              PLOT TWIST
            </Text>
          </PopIn>
        ) : null}
        {picks.length === 0 ? null : (
          <View style={styles.faces} aria-hidden testID="call-callers">
            {picks.map((pick, n) => (
              <PopIn
                key={pick.person.personId}
                arrives={arrives}
                delay={after === 0 ? 0 : after + (before + n) * FACE_AFTER}
                style={[styles.face, n === 0 ? null : styles.nextFace]}
              >
                <PersonAvatar person={pick.person} you={pick.you} size={FACE} />
              </PopIn>
            ))}
          </View>
        )}
        {right ? <Icon name="check" size={CHECK} color={universe.ink} /> : null}
      </Answer>
    </View>
  );
}

const styles = StyleSheet.create({
  answer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2.5'],
    minHeight: 46,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing['2.5'],
  },
  round: { borderRadius: radius.card },
  over: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  letter: {
    minWidth: 24,
    minHeight: 24,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  words: { flex: 1 },
  check: { width: CHECK },
  twist: {
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[1],
    borderRadius: radius.pill,
    backgroundColor: universe.ink,
  },
  faces: { flexDirection: 'row' },
  face: { borderRadius: FACE / 2 + 2, borderWidth: 2, borderColor: universe.paper },
  nextFace: { marginLeft: -9 },
});
