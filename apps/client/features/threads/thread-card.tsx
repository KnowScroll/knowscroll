import { useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { openPartWords } from '@knowscroll/client-core';
import type { PublicPersonRef } from '@knowscroll/contracts';
import { spacing, universe } from '@knowscroll/design-tokens';
import { CardButton, CardSheet, printedSurface, Text, useTalkTheme } from '@knowscroll/ui';
import { closeThen, onceGone } from '../../platform/close-then';
import { CardTile } from '../conversations/card-tile';
import { CHAT_RAIL_WIDTH } from '../conversations/chat-rail';
import { playingPartWords } from './next-part-button';
import { othersIn, PartList, PeopleList, ThreadWaysOut, useAsking, type ThreadActions } from './thread-card-parts';
import { WorldCluster } from './world-cluster';

const INVITE = { icon: 'personAdd', words: 'Invite', label: 'Invite a friend to this thread' } as const;

const muteWords = (muted: boolean) =>
  ({
    icon: muted ? 'bell' : 'bellOff',
    words: muted ? 'Unmute' : 'Mute',
    label: muted ? 'Unmute this thread' : 'Mute this thread',
  }) as const;

/**
 * The card behind a thread's worlds and name (D-509): what it is and who is in it, your next part, mute; every part with
 * who is there; the people; and the ways out. It holds what the Series sheet, the people sheet and Thread options did.
 */
export function ThreadCard({
  visible,
  onClose,
  ...chat
}: ThreadActions & { readonly visible: boolean; readonly onClose: () => void }) {
  const { title, about, people, standing, participants, invites, places, episodes, muted } = chat;
  const { onOpen, onPart, onMute, onSearch, onInvite, onReport } = chat;
  const [asking, setAsking] = useAsking();
  /** What to open once this one has gone: a phone shows only one sheet at a time. */
  const next = useRef<() => void>(undefined);
  const mute = muteWords(muted);
  const leaving = (then: () => void) => closeThen(onClose, then);
  const after = (then: () => void) => {
    next.current = then;
    onClose();
  };
  const report = (person: PublicPersonRef) => after(() => onReport(person));
  return (
    <CardSheet
      visible={visible}
      label={title}
      onClose={onClose}
      onGone={() => {
        setAsking(undefined);
        next.current?.();
        next.current = undefined;
      }}
      testID="thread-card"
      head={
        <View style={styles.head}>
          <WorldCluster paper standing={standing} places={places} others={othersIn(participants)} middle={78} />
          <Text variant="heading" heading={2} color={universe.ink} align="center" style={styles.title}>
            {title}
          </Text>
          <Text variant="notice" color={universe.ink2} align="center">
            {`${about} · ${people}`}
          </Text>
        </View>
      }
    >
      {asking === undefined ? (
        <>
          <View style={styles.tiles}>
            {standing.next === undefined ? null : (
              <CardTile
                main
                icon={standing.next.kind === 'reel' ? 'play' : 'book'}
                words={openPartWords(standing.next)}
                label={openPartWords(standing.next)}
                onPress={() => leaving(() => onOpen(standing.next!))}
              />
            )}
            <CardTile {...INVITE} onPress={() => after(onInvite)} />
            <CardTile
              icon="search"
              words="Search"
              label="Search this thread"
              onPress={() => {
                next.current = onceGone(onClose, onSearch);
              }}
            />
            <CardTile {...mute} onPress={() => onMute(!muted)} />
          </View>
          <PartList {...chat} size={40} leaving={leaving} onPart={(episode) => after(() => onPart(episode))} />
          <View style={styles.section}>
            <PeopleList
              participants={participants}
              invites={invites}
              places={places}
              total={episodes.length}
              size={40}
              now={new Date()}
            />
          </View>
        </>
      ) : null}
      <View style={styles.out}>
        <ThreadWaysOut {...chat} asking={asking} onAsk={setAsking} onReport={report} />
      </View>
    </CardSheet>
  );
}

/** The thread card, lying flat beside the thread on a desktop (D-509). */
export function ThreadPanel(chat: ThreadActions) {
  const { title, about, standing, participants, invites, places, episodes, muted, onOpen, onMute, onSearch, onInvite } =
    chat;
  const theme = useTalkTheme();
  const [asking, setAsking] = useAsking();
  const mute = muteWords(muted);
  // Beside the thread its player is in view, so while your next part plays there this button is for that.
  const player = chat.player?.episode === standing.next ? chat.player : undefined;
  return (
    <View
      role="complementary"
      aria-label="In this thread"
      style={[styles.panel, { backgroundColor: theme.panel }]}
      testID="thread-panel"
      {...printedSurface()}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.sections}>
          <View style={styles.top}>
            <WorldCluster paper standing={standing} places={places} others={othersIn(participants)} middle={49} />
            <View style={styles.grows}>
              <Text variant="title" heading={2} color={universe.ink}>
                {title}
              </Text>
              <Text variant="notice" color={universe.ink2}>
                {about}
              </Text>
            </View>
          </View>
          <View style={styles.ways}>
            {player !== undefined ? (
              <CardButton
                wide
                kind="main"
                icon={player.playing ? 'pause' : 'play'}
                label={playingPartWords(player)}
                onPress={player.onToggle}
              />
            ) : standing.next === undefined ? null : (
              <CardButton
                wide
                kind="main"
                icon={standing.next.kind === 'reel' ? 'play' : 'book'}
                label={openPartWords(standing.next)}
                onPress={() => onOpen(standing.next!)}
              />
            )}
            <View style={styles.actions}>
              <CardButton
                icon={INVITE.icon}
                label={INVITE.words}
                accessibilityLabel={INVITE.label}
                onPress={onInvite}
              />
              <CardButton
                round
                icon="search"
                label="Search"
                accessibilityLabel="Search this thread"
                onPress={onSearch}
              />
              <CardButton
                round
                icon={mute.icon}
                label={mute.words}
                accessibilityLabel={mute.label}
                onPress={() => onMute(!muted)}
              />
            </View>
          </View>
          <PartList {...chat} size={36} leaving={(then) => then()} />
          <PeopleList
            participants={participants}
            invites={invites}
            places={places}
            total={episodes.length}
            size={32}
            now={new Date()}
          />
        </View>
        <ThreadWaysOut
          {...chat}
          asking={asking}
          onAsk={setAsking}
          onReport={(person) => {
            setAsking(undefined);
            chat.onReport(person);
          }}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', paddingTop: 7 },
  title: { marginTop: spacing['3.5'], marginBottom: spacing[1] },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[4], marginBottom: 18 },
  section: { marginTop: spacing['2.5'] },
  out: { paddingTop: 6 },
  panel: { width: CHAT_RAIL_WIDTH },
  content: { flexGrow: 1, justifyContent: 'space-between', gap: spacing[4], padding: spacing[6] },
  sections: { gap: spacing[5] },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing['3.5'] },
  grows: { flex: 1 },
  ways: { gap: spacing[3] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
});
