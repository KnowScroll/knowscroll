import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type HostInstance } from 'react-native';
import { radius, spacing, type TalkThemeName } from '@knowscroll/design-tokens';
import {
  FootBand,
  PlusMenu,
  TalkBubble,
  TalkGround,
  TalkThemeProvider,
  Text,
  useTalkTheme,
  type Spot,
} from '@knowscroll/ui';
import { CHAT_HEADER_ROOM, ChatHeader } from '../conversations/chat-header';
import { Composer } from '../conversations/composer';
import { NameCard } from '../conversations/name-card';
import { PersonAvatar } from '../conversations/person-avatar';
import type { SharedHere } from '../conversations/shared-here';
import { WorkCard } from '../conversations/work-card';

/** Authored people and titles, never product data. */
const peer = {
  kind: 'person' as const,
  personId: '0199a000-0000-7000-8000-0000000000a1',
  handle: 'gallery.ravi',
  displayName: 'Ravi Menon',
};
const longName = { ...peer, displayName: 'Venkatanarasimharajuvaripeta Lakshminarayanan' };
const asset = (n: number) => `0199a000-0000-7000-8000-0000000000b${String(n)}`;
const shared = (now: number): SharedHere[] => [
  { kind: 'scroll', title: 'Why the Moon and Sun make tides', at: new Date(now), assetId: asset(1), by: 'Ravi Menon' },
  { kind: 'reel', title: 'The day the tide turns', at: new Date(now - 86_400_000), assetId: asset(2), by: undefined },
  {
    kind: 'thread',
    title: 'Moon & tides',
    at: new Date(now - 2 * 86_400_000),
    assetId: asset(3),
    thread: { threadId: asset(4), membershipId: asset(5), membershipRevision: 1 },
    people: ['Ravi Menon', 'Meera Iyer'],
  },
];
const lines = [
  'part 1 dekha?',
  'haan, moon ka bulge samajh aaya',
  'wait until you see part 2. the far side has one too',
];

function ChatWithCard({ name, long }: { readonly name: TalkThemeName; readonly long: boolean }) {
  const theme = useTalkTheme();
  const [card, setCard] = useState<{ readonly open: boolean; readonly from?: Spot }>({ open: false });
  const [muted, setMuted] = useState(false);
  const [entries] = useState(() => shared(Date.now()));
  const person = long ? longName : peer;
  const close = () => setCard({ ...card, open: false });
  return (
    <View style={styles.stage} testID={`talk-gallery-header-${name}`}>
      <TalkGround />
      <ScrollView contentContainerStyle={styles.messages}>
        {[...lines, ...lines].map((line, n) => (
          <View key={`${String(n)}:${line}`} style={n % 2 === 0 ? styles.theirs : styles.mine}>
            <TalkBubble mine={n % 2 === 1}>
              <Text variant="bubble" color={n % 2 === 1 ? theme.bubbleOwn.text : theme.bubbleOther.text}>
                {line}
              </Text>
            </TalkBubble>
          </View>
        ))}
      </ScrollView>
      <ChatHeader
        back={{ waiting: long ? 12 : 3, onPress: () => undefined }}
        face={(size) => <PersonAvatar person={person} size={size} />}
        name={person.displayName}
        onOpen={(from) => setCard({ open: true, from })}
      />
      <NameCard
        visible={card.open}
        from={card.from}
        onClose={close}
        peer={person}
        muted={muted}
        ended={false}
        accountDeleted={false}
        shared={entries}
        complete
        onUniverse={close}
        onStartThread={close}
        onSearch={close}
        onMute={setMuted}
        onLeave={close}
        onBlock={close}
        onReport={close}
      />
    </View>
  );
}

/** The header over a chat and the card behind it (D-505), on both grounds, with a short name and a very long one. */
export function HeaderAndCard() {
  return (
    <>
      {(['sky', 'daylight'] as const).map((name) => (
        <TalkThemeProvider key={name} name={name}>
          <ChatWithCard name={name} long={name === 'daylight'} />
        </TalkThemeProvider>
      ))}
    </>
  );
}

const card = {
  status: 'available' as const,
  target: { assetId: asset(1), assetRevision: 1 },
  metadata: {
    kind: 'scroll' as const,
    title: 'Why the Moon and Sun make tides',
    summary: 'Two bulges, one turning Earth.',
    language: 'en',
  },
};

function BoxAndMenu({ name }: { readonly name: TalkThemeName }) {
  const plus = useRef<HostInstance>(null);
  const [menu, setMenu] = useState<{ readonly open: boolean; readonly from?: Spot }>({ open: false });
  const [draft, setDraft] = useState('');
  const close = () => setMenu({ ...menu, open: false });
  return (
    <View style={styles.stage} testID={`talk-gallery-box-${name}`}>
      <TalkGround />
      <View style={styles.chat}>
        <ScrollView contentContainerStyle={styles.foot}>
          <View style={styles.theirs}>
            <WorkCard card={card} note="this one explains it" onTogether={() => undefined} />
          </View>
        </ScrollView>
        <FootBand />
      </View>
      <Composer
        name="Ravi Menon"
        value={draft}
        onChange={setDraft}
        onSend={() => setDraft('')}
        plusPlace={plus}
        plusOpen={menu.open}
        onPlus={() => plus.current?.measureInWindow((x, y, size) => setMenu({ open: true, from: { x, y, size } }))}
      />
      <PlusMenu
        visible={menu.open}
        label="Share or start"
        from={menu.from}
        onClose={close}
        rows={[
          {
            icon: 'share',
            label: 'Share a Reel or Scroll',
            detail: 'Send something from Keep or Explore',
            onPress: close,
          },
          {
            icon: 'branch',
            label: 'Start a thread',
            detail: 'Read a series with Ravi Menon, part by part',
            onPress: close,
          },
        ]}
        testID={`talk-gallery-menu-${name}`}
      />
    </View>
  );
}

/** A shared card, the message box and the menu of its + (D-505), on both grounds. */
export function CardBoxAndMenu() {
  return (
    <>
      {(['sky', 'daylight'] as const).map((name) => (
        <TalkThemeProvider key={name} name={name}>
          <BoxAndMenu name={name} />
        </TalkThemeProvider>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  chat: { flex: 1 },
  foot: { flexGrow: 1, justifyContent: 'flex-end', padding: spacing[4], paddingBottom: spacing[5] },
  stage: { height: 480, borderRadius: radius.panel, overflow: 'hidden' },
  messages: { gap: spacing[2], padding: spacing[4], paddingTop: CHAT_HEADER_ROOM },
  theirs: { alignItems: 'flex-start' },
  mine: { alignItems: 'flex-end' },
});
