import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { aboutThread, peopleInThread, threadStanding } from '@knowscroll/client-core';
import type { ThreadCall, ThreadEpisode, ThreadParticipant, ThreadPlace } from '@knowscroll/contracts';
import { radius, spacing, type TalkThemeName } from '@knowscroll/design-tokens';
import { TalkGround, TalkThemeProvider } from '@knowscroll/ui';
import { ChatHeader } from '../conversations/chat-header';
import { NextPartButton } from '../threads/next-part-button';
import { ThreadCard } from '../threads/thread-card';
import { othersIn } from '../threads/thread-card-parts';
import { WorldCluster } from '../threads/world-cluster';

/** Authored people, titles and questions, never product data. */
const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const names = ['Asha Rao', 'Ravi Menon', 'Meera Iyer', 'Kenji Mori', 'Venkatanarasimharajuvaripeta Lakshminarayanan'];
const people = names.map((displayName, n) => ({
  kind: 'person' as const,
  personId: id(0xc0 + n),
  handle: `gallery.${String(n)}`,
  displayName,
}));
const titles = ['The Moon and the Sun', 'Twice a month', 'Why the same pull feels different on every coast'];
const parts = (count: number): readonly ThreadEpisode[] =>
  Array.from({ length: count }, (_, n) => ({
    assetId: id(0x300 + n),
    assetRevision: 1,
    kind: n % 4 === 3 ? ('reel' as const) : ('scroll' as const),
    part: n + 1,
    title: titles[n % titles.length]!,
    state: n === 4 ? ('unavailable' as const) : n === 2 && count > 3 ? ('corrected' as const) : ('ready' as const),
    visited: n === 0,
  }));
const at = (who: number, part: number, state: 'on' | 'finished'): ThreadPlace => ({
  person: people[who]!,
  you: who === 0,
  part,
  state,
  day: '2026-12-12',
});
const call = (part: number, stage: 'open' | 'locked' | 'revealed'): ThreadCall => {
  const base = {
    part,
    assetId: id(0x300 + part - 1),
    assetRevision: 1,
    prompt: 'How many bulges does the sea have?',
    options: ['One', 'Two'],
    called: 1,
    of: 3,
  };
  if (stage === 'open') return { ...base, stage };
  if (stage === 'locked') return { ...base, stage, option: 1 };
  return { ...base, stage, option: 1, answer: 1, explain: 'One on each side.', right: true, picks: [], rightCount: 1 };
};

const threads = {
  series: {
    title: 'Moon & tides',
    episodes: parts(3),
    places: [at(0, 1, 'finished'), at(1, 2, 'on'), at(2, 1, 'finished')],
    calls: [call(1, 'revealed'), call(2, 'open'), call(3, 'locked')],
    members: 3,
  },
  long: {
    title: 'Everything the Moon does to the sea, the land and the length of our days',
    episodes: parts(12),
    places: [at(0, 3, 'finished'), at(1, 4, 'on'), at(2, 4, 'finished'), at(3, 4, 'on')],
    calls: [],
    members: 5,
  },
} as const;

const nothing = () => undefined;
/** The button's words show every time here, and not only the first. */
const forgets = { get: nothing, set: nothing, remove: nothing };

function Thread({ kind, ground }: { readonly kind: keyof typeof threads; readonly ground: TalkThemeName }) {
  const { title, episodes, places, calls, members } = threads[kind];
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [hidden, setHidden] = useState(false);
  const participants: readonly ThreadParticipant[] = people
    .slice(0, members)
    .map((person, n) => ({ person, role: n === 1 ? 'starter' : 'member', joined: n !== 4, you: n === 0 }));
  const standing = threadStanding(episodes, places[0]);
  if (standing === undefined) return null;
  const others = othersIn(participants);
  return (
    <View style={styles.stage} testID={`talk-gallery-thread-${kind}-${ground}`}>
      <TalkGround />
      <ChatHeader
        back={{ waiting: 3, onPress: nothing }}
        face={() => (
          <View style={styles.cluster}>
            <WorldCluster standing={standing} places={places} others={others} middle={54} />
          </View>
        )}
        name={title}
        opens="Open the thread card"
        onOpen={() => setOpen(true)}
        right={
          standing.next === undefined ? undefined : (
            <NextPartButton episode={standing.next} storage={forgets} onOpen={nothing} />
          )
        }
      />
      <ThreadCard
        visible={open}
        onClose={() => setOpen(false)}
        title={title}
        about={aboutThread('series', episodes)}
        people={peopleInThread(participants)}
        standing={standing}
        episodes={episodes}
        participants={participants}
        places={places}
        calls={calls}
        muted={muted}
        hiding={{ on: hidden, busy: false, onChange: setHidden }}
        hrefOf={() => undefined}
        onOpen={nothing}
        onCall={nothing}
        onMap={undefined}
        onMute={setMuted}
        onLeave={nothing}
        onReport={nothing}
      />
    </View>
  );
}

/** A thread's header with its worlds and round button, and the card behind it (D-509): a short series and a long one. */
export function Threads() {
  return (
    <>
      {(['sky', 'daylight'] as const).map((ground) => (
        <TalkThemeProvider key={ground} name={ground}>
          <View style={styles.pair}>
            <Thread kind="series" ground={ground} />
            <Thread kind="long" ground={ground} />
          </View>
        </TalkThemeProvider>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  pair: { gap: spacing[4] },
  stage: { height: 180, borderRadius: radius.panel, overflow: 'hidden' },
  cluster: { paddingBottom: 5 },
});
