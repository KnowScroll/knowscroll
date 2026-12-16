import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ThreadCall } from '@knowscroll/contracts';
import { radius, spacing } from '@knowscroll/design-tokens';
import { TalkButton, TalkGround, TalkThemeProvider, Unfold, useTalkTheme } from '@knowscroll/ui';
import { CallCard, type CallCardProps } from '../threads/call-card';

/** Authored people and words, never product data. */
const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: `0199a000-0000-7000-8000-0000000000e${String(n)}`,
  handle: `gallery.call.${String(n)}`,
  displayName,
});
const [you, ravi, kenji] = [person(1, 'Asha Rao'), person(2, 'Ravi Menon'), person(3, 'Kenji Mori')];
const base = {
  part: 2,
  assetId: '0199a000-0000-7000-8000-0000000000f1',
  assetRevision: 1,
  prompt: 'When are tides biggest?',
  options: ['At full and new moon', 'At half moon', 'The same every day'],
  called: 2,
  of: 3,
};
const revealed = (option: number): ThreadCall => ({
  ...base,
  stage: 'revealed',
  called: 3,
  option,
  answer: 0,
  explain: 'At full and new moon the Sun and the Moon pull along one line.',
  ...(option === 0 ? {} : { twist: 'At half moon the two pulls work against each other.' }),
  right: option === 0,
  picks: [
    { person: you, you: true, option, right: option === 0 },
    { person: kenji, you: false, option: 0, right: true },
    { person: ravi, you: false, option: 1, right: false },
  ],
  rightCount: option === 0 ? 2 : 1,
});
const open: ThreadCall = { ...base, stage: 'open' };
const locked: ThreadCall = { ...base, stage: 'locked', option: 1 };
const none = () => undefined;
const still = { everyone: false, picked: undefined, onPick: none, onLock: none, onAway: none, onShow: none };

const states: readonly (Partial<CallCardProps> & { readonly name: string; readonly call: ThreadCall })[] = [
  { name: 'open', call: open },
  { name: 'picked', call: open, picked: 1 },
  { name: 'paused', call: open, picked: 1, notice: 'paused' },
  { name: 'locked', call: locked },
  { name: 'covered', call: revealed(1), covered: true },
  { name: 'right', call: revealed(0) },
  { name: 'twist', call: revealed(1) },
  { name: 'closed', call: { ...base, stage: 'closed', reason: 'started' } },
  { name: 'updated', call: { ...open, updated: 'held' } },
  { name: 'folded', call: open, folded: true },
];

/** One call from the first look to the reveal, with its motion. */
function Played() {
  const theme = useTalkTheme();
  const [call, setCall] = useState(open);
  const [picked, setPicked] = useState<number>();
  const [there, setThere] = useState(true);
  return (
    <View style={styles.played}>
      <Unfold show={there} style={[styles.card, { boxShadow: theme.card.shadow }]}>
        <CallCard
          {...still}
          call={call}
          picked={picked}
          arrives={call.stage === 'revealed'}
          onPick={setPicked}
          onLock={() => setCall({ ...base, stage: 'locked', called: 3, option: picked ?? 0 })}
          onAway={() => setThere(false)}
        />
      </Unfold>
      <View style={styles.buttons}>
        {call.stage === 'locked' ? <TalkButton label="Reveal" onPress={() => setCall(revealed(call.option))} /> : null}
        <TalkButton
          label="Start again"
          onPress={() => {
            setCall(open);
            setPicked(undefined);
            setThere(true);
          }}
        />
      </View>
    </View>
  );
}

function Still({ name, ...state }: (typeof states)[number]) {
  const theme = useTalkTheme();
  return (
    <View style={[styles.card, { boxShadow: theme.card.shadow }]} testID={`gallery-call-${theme.name}-${name}`}>
      <CallCard {...still} {...state} />
    </View>
  );
}

/** "Call it" (D-512), on both grounds: one that can be played, and every state it can be in. */
export function Call() {
  return (
    <>
      {(['sky', 'daylight'] as const).map((name) => (
        <TalkThemeProvider key={name} name={name}>
          <View style={styles.stage} testID={`talk-gallery-call-${name}`}>
            <TalkGround />
            <Played />
            {states.map((state) => (
              <Still key={state.name} {...state} />
            ))}
          </View>
        </TalkThemeProvider>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  stage: { borderRadius: radius.card, overflow: 'hidden', padding: spacing[5], gap: spacing[5] },
  played: { gap: spacing[3] },
  card: { borderRadius: radius.sheet - 6, overflow: 'hidden' },
  buttons: { flexDirection: 'row', gap: spacing[2] },
});
