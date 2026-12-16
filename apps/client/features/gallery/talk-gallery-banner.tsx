import { StyleSheet, View } from 'react-native';
import type { Banner, MessageBanner } from '@knowscroll/client-core';
import { radius, spacing } from '@knowscroll/design-tokens';
import { TalkGround, TalkThemeProvider } from '@knowscroll/ui';
import { BannerCard } from '../notices/banner-card';

/** Authored people and words, never product data. */
const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: id(n),
  handle: `gallery.${String(n)}`,
  displayName,
});
const ravi = person(1, 'Ravi Menon');
const meera = person(2, 'Meera Iyer');
const message = (n: number, from: typeof ravi, words: string, count = 1): MessageBanner => ({
  chatId: id(n),
  opens: { kind: 'direct', ref: { conversationId: id(n), membershipId: id(n + 1), membershipRevision: 1 } },
  thread: undefined,
  from,
  words,
  sequence: 1,
  count,
});
const fromRavi = message(20, ravi, 'Did you see the second part? The Sun bit is wild.');

const banners: readonly Banner[] = [
  { kind: 'message', key: fromRavi.chatId, message: fromRavi },
  {
    kind: 'notice',
    key: id(40),
    notice: {
      noticeId: id(40),
      kind: 'mention',
      room: { roomId: id(41), name: 'Moon and tides' },
      actor: meera,
      preview: '@Asha can you pin the reading list for Thursday?',
      createdAt: '2026-12-16T08:00:00.000Z',
    },
  },
  { kind: 'many', key: 'many', messages: [message(20, ravi, 'look', 2), message(30, meera, 'done')] },
];
const nothing = () => undefined;

/** The banners (D-508), standing still: a message, a mention in a room, and several chats at once. */
export function Banners() {
  return (
    <TalkThemeProvider name="daylight">
      <View style={styles.stage}>
        <TalkGround />
        {banners.map((banner) => (
          <BannerCard
            key={banner.key}
            banner={banner}
            about={banner.key}
            onOpen={nothing}
            onAway={nothing}
            onOver={nothing}
          />
        ))}
      </View>
    </TalkThemeProvider>
  );
}

const styles = StyleSheet.create({
  stage: { borderRadius: radius.panel, overflow: 'hidden', padding: spacing[4], gap: spacing[4] },
});
