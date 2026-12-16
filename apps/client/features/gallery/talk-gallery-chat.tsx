import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { radius, spacing, type TalkThemeName } from '@knowscroll/design-tokens';
import { TalkBubble, TalkGround, TalkThemeProvider, Text, useTalkTheme, type Spot } from '@knowscroll/ui';
import { CHAT_HEADER_ROOM, ChatHeader } from '../conversations/chat-header';
import { NameCard } from '../conversations/name-card';
import { PersonAvatar } from '../conversations/person-avatar';
import type { SharedHere } from '../conversations/shared-here';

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

const styles = StyleSheet.create({
  stage: { height: 480, borderRadius: radius.panel, overflow: 'hidden' },
  messages: { gap: spacing[2], padding: spacing[4], paddingTop: CHAT_HEADER_ROOM },
  theirs: { alignItems: 'flex-start' },
  mine: { alignItems: 'flex-end' },
});
