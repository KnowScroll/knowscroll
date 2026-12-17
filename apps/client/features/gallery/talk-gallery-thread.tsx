import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { aboutThread, peopleInThread, threadStanding } from '@knowscroll/client-core';
import type { ThreadCall, ThreadEpisode, ThreadParticipant, ThreadPlace } from '@knowscroll/contracts';
import { radius, spacing, type TalkThemeName } from '@knowscroll/design-tokens';
import { CardButton, TalkGround, TalkThemeProvider } from '@knowscroll/ui';
import { CHAT_HEADER_ROOM, ChatHeader } from '../conversations/chat-header';
import { InviteSheet } from '../threads/invite-sheet';
import { LiveLine, useMovedOn } from '../threads/live-line';
import { NextPartButton } from '../threads/next-part-button';
import { PartSheet } from '../threads/part-sheet';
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
const friends = {
  status: 'ready' as const,
  items: people.slice(1).map((person) => ({ person, conversation: undefined, pairRevision: 1 })),
  again: nothing,
};
/** The button's words show every time here, and not only the first. */
const forgets = { get: nothing, set: nothing, remove: nothing };

function Thread({ kind, ground }: { readonly kind: keyof typeof threads; readonly ground: TalkThemeName }) {
  const { title, episodes, calls, members } = threads[kind];
  const [places, setPlaces] = useState<readonly ThreadPlace[]>(threads[kind].places);
  const moved = useMovedOn(places, true);
  const [sheet, setSheet] = useState<{ readonly open: boolean; readonly episode: ThreadEpisode }>();
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [asked, setAsked] = useState<readonly string[]>([]);
  const participants: readonly ThreadParticipant[] = people
    .filter(({ personId }, n) => n < members || asked.includes(personId))
    .map((person, n) => ({
      person,
      role: n === 1 ? 'starter' : 'member',
      joined: n < Math.min(members, 4),
      you: n === 0,
    }));
  const invites = participants
    .filter(({ joined }) => !joined)
    .map(({ person }) => ({
      person,
      by: people[asked.includes(person.personId) ? 0 : 1]!,
      afterSequence: 0,
      invitedAt: '2026-12-12T18:00:00.000Z',
    }));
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
        invites={invites}
        places={places}
        calls={calls}
        muted={muted}
        hiding={{ on: hidden, busy: false, onChange: setHidden }}
        onOpen={nothing}
        onPart={(episode) => setSheet({ open: true, episode })}
        onCall={nothing}
        onMap={undefined}
        onMute={setMuted}
        onSearch={nothing}
        onInvite={() => setInviting(true)}
        onLeave={nothing}
        onReport={nothing}
      />
      <InviteSheet
        visible={inviting}
        title={title}
        friends={friends}
        participants={participants}
        onInvite={(personId) => {
          setAsked([...asked, personId]);
          return Promise.resolve('invited');
        }}
        onInvited={nothing}
        onNoFriends={nothing}
        onClose={() => setInviting(false)}
      />
      {sheet === undefined ? null : (
        <PartSheet
          visible={sheet.open}
          episode={sheet.episode}
          total={episodes.length}
          standing={standing}
          places={places}
          others={others}
          call={calls.find(({ part }) => part === sheet.episode.part)}
          hrefOf={nothing}
          onClose={() => setSheet({ ...sheet, open: false })}
          onOpen={nothing}
          onMoment={nothing}
          onCall={nothing}
        />
      )}
      <LiveLine moved={moved} top={CHAT_HEADER_ROOM} />
      <View style={styles.moves}>
        <CardButton
          small
          label="Ravi moves on"
          onPress={() =>
            setPlaces(
              places.map((place, n) =>
                n === 1 ? { ...place, part: Math.min(place.part + 1, episodes.length) } : place,
              ),
            )
          }
        />
      </View>
    </View>
  );
}

/** A thread's header with its worlds and round button, the card behind it, and a friend who moves on (D-509): a short series and a long one. */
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
  moves: { position: 'absolute', left: spacing[3], bottom: spacing[3] },
  stage: { height: 220, borderRadius: radius.panel, overflow: 'hidden' },
  cluster: { paddingBottom: 5 },
});
