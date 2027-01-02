import { useRouter } from 'expo-router';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  tidyCut,
  foundView,
  hasWords,
  markWords,
  searchable,
  threadRowView,
  type TalkSearch,
  type TalkSearchState,
} from '@knowscroll/client-core';
import type { TalkSearchHit } from '@knowscroll/contracts';
import { spacing } from '@knowscroll/design-tokens';
import {
  Button,
  FadeIn,
  FoundGroup,
  FoundRow,
  Icon,
  ScreenReaderOnly,
  TalkButton,
  Text,
  useTalkTheme,
  type IconName,
} from '@knowscroll/ui';
import { chatOpens } from '../conversations/chat-opening';
import { conversationHref } from '../conversations/conversation-links';
import { PersonAvatar } from '../conversations/person-avatar';
import { PersonRow } from '../conversations/person-row';
import type { TalkLists } from '../conversations/talk-list';
import { Shown, useShows } from '../access/shown';
import { RoomRow } from '../rooms/room-row';
import { threadHref } from '../threads/thread-links';
import { ThreadRow } from '../threads/thread-row';
import { opensAtFound, useFoundHere } from './found-message';

/** How many chats, threads and rooms show before the person asks for all of them: the messages are under them. */
const NAMES_FIRST = 5;
/** How long a search may take before it says that it is still looking: most are there sooner. */
const SLOW_MS = 400;

const NOT_KEPT = 'What you type here isn’t kept.';

/**
 * The chats, threads and rooms with these words in their name, from the lists Talk has. The list of chats comes a page at a
 * time, so the rest of it is read while somebody searches. Nothing that was typed leaves the phone for this.
 */
function useNames(lists: TalkLists, words: string | undefined): readonly { key: string; row: ReactNode }[] {
  const { older } = lists;
  const more = words !== undefined && older.hasMore && !older.loadingMore && !older.failed;
  useEffect(() => {
    if (more) older.loadMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- each page that came asks for the next one; `loadMore` is new each time
  }, [more, older.items.length]);
  if (words === undefined) return [];
  return [
    ...lists.people
      .filter(({ peer }) => hasWords(`${peer.displayName} @${peer.handle}`, words))
      .map((item) => ({ key: item.conversation.conversationId, row: <PersonRow item={item} found={words} /> })),
    ...lists.threads
      .filter((item) => hasWords(threadRowView(item).title, words))
      .map((item) => ({ key: item.thread.threadId, row: <ThreadRow item={item} found={words} /> })),
    ...lists.rooms
      .filter(({ room }) => hasWords(room.name, words))
      .map((item) => ({ key: item.room.roomId, row: <RoomRow item={item} found={words} /> })),
  ];
}

/** One message that was found. Pressing it opens its chat at that message. */
function Hit({ hit, words, now, oneChat }: { hit: TalkSearchHit; words: string; now: Date; oneChat: boolean }) {
  const router = useRouter();
  const here = useFoundHere();
  const { chatId, label, who, where, day } = foundView(hit, now, oneChat);
  const { place, messageId, sequence, around } = hit;
  const href = place.kind === 'thread' ? threadHref(place.thread) : conversationHref(place.conversation);
  const open = () => {
    const found = { chatId, messageId, sequence, around, words };
    if (here?.chatId === chatId) {
      here.show(found);
      return;
    }
    if (!opensAtFound(found)) return;
    chatOpens(chatId);
    router.push(href);
  };
  return (
    <FoundRow
      label={label}
      href={href}
      onPress={open}
      leading={<PersonAvatar person={hit.author} you={hit.mine} size={36} />}
      who={who}
      where={where}
      day={day}
      pieces={markWords(tidyCut(hit.excerpt), words)}
      current={here?.found?.messageId === messageId}
      testID={`found-${messageId}`}
    />
  );
}

/** One thing to know, with its picture. */
function Fact({ icon, children }: { readonly icon: IconName; readonly children: string }) {
  const theme = useTalkTheme();
  return (
    <View style={styles.fact}>
      <View aria-hidden>
        <Icon name={icon} size={20} color={theme.text} />
      </View>
      <Text variant="notice" color={theme.textQuiet} style={styles.grows}>
        {children}
      </Text>
    </View>
  );
}

/** What stands here while there is nothing to list: a heading, a line, and what to know about searching. */
function Words({
  title,
  line,
  level,
  children,
}: {
  readonly title: string;
  readonly line: string;
  readonly level: 1 | 2;
  readonly children?: ReactNode;
}) {
  const theme = useTalkTheme();
  return (
    <View style={styles.words}>
      <Text variant="title" heading={level} color={theme.text}>
        {title}
      </Text>
      <Text variant="bodyS" color={theme.textQuiet}>
        {line}
      </Text>
      {children}
    </View>
  );
}

/** Something didn't come, with the way to ask again. */
function Trouble({ title, line, onAgain }: { title: string; line: string; onAgain: () => void }) {
  const theme = useTalkTheme();
  return (
    <View style={styles.trouble} testID="search-trouble">
      <Text variant="ui" color={theme.text}>
        {title}
      </Text>
      <Text variant="notice" color={theme.textQuiet}>
        {line}
      </Text>
      <TalkButton label="Try again" icon="retry" onPress={onAgain} />
    </View>
  );
}

/** What can be found by its name. */
function useNamedPlaces(): string {
  const shows = useShows();
  const threads = shows('words:threads');
  if (!shows('words:rooms')) return threads ? 'a chat or a thread' : 'a chat';
  return threads ? 'a chat, a thread or a room' : 'a chat or a room';
}

/** The same as the heading over what was found by its name. */
function useNamedHeading(): string {
  const shows = useShows();
  const threads = shows('words:threads');
  if (!shows('words:rooms')) return threads ? 'Chats and threads' : 'Chats';
  return threads ? 'Chats, threads and rooms' : 'Chats and rooms';
}

/** What a screen reader hears once an answer is there. */
function summary({ phase, hasMore }: TalkSearchState, hits: readonly TalkSearchHit[], names: number): string {
  if (phase === 'too_slow') return 'That took too long.';
  if (phase === 'failed') return 'Couldn’t search your messages.';
  if (phase !== 'ready') return '';
  const messages = `${String(hits.length)}${hasMore ? ' or more' : ''} ${hits.length === 1 ? 'message' : 'messages'}`;
  return names === 0 ? `${messages} found.` : `${String(names)} by name and ${messages} found.`;
}

/**
 * What a search of Talk found (D-511): first the chats, threads and rooms with the words in their name, then the messages,
 * newest first. Before anything is typed it says what can be found here, and that nothing of it is kept.
 */
export function SearchResults({
  lists,
  search,
  level,
}: {
  readonly lists: TalkLists;
  readonly search: TalkSearch;
  /** The level of the search's own heading: 1 where it is the page. */
  readonly level: 1 | 2;
}) {
  const theme = useTalkTheme();
  const state = useSyncExternalStore(search.subscribe, search.getState, search.getState);
  const [all, setAll] = useState<string>();
  const oneChat = search.within !== undefined;
  const words = searchable(state.typed);
  const names = useNames(lists, oneChat ? undefined : words);
  const places = useNamedPlaces();
  const heading = useNamedHeading();
  const threads = useShows()('words:threads');
  if (words === undefined)
    return oneChat ? (
      <Words level={level} title="Search this chat" line="Find any message here by its words.">
        <Fact icon="shield">{`${NOT_KEPT} There is no search history.`}</Fact>
      </Words>
    ) : (
      <Words level={level} title="Search Talk" line={`Find ${places} by name, or any message by its words.`}>
        <Fact icon="eye">You only find what you can open right now.</Fact>
        <Fact icon="shield">{`${NOT_KEPT} There is no search history.`}</Fact>
        <Shown part="words:rooms">
          <Fact icon="house">Rooms are found by name. Messages in rooms aren’t searched yet.</Fact>
        </Shown>
      </Words>
    );
  const { phase, hasMore } = state;
  // What was found in a thread goes with threads, also when it is on the screen already.
  const hits = threads ? state.hits : state.hits.filter(({ place }) => place.kind !== 'thread');
  const now = new Date();
  /** More chats are being read, so a name can still turn up. */
  const { older } = lists;
  const reading = !oneChat && (lists.state === 'loading' || older.loadingMore || (older.hasMore && !older.failed));
  const unread = !oneChat && !reading && (lists.failed || older.failed);
  const nothing = phase === 'ready' && hits.length === 0 && !hasMore && names.length === 0 && !reading && !unread;
  const shown = all === words ? names : names.slice(0, NAMES_FIRST);
  const below = (level + 1) as 2 | 3;
  return (
    <View>
      {/* It is there from the first letter on: a screen reader only hears what changes in a place it already knows. */}
      <ScreenReaderOnly>
        <View accessibilityLiveRegion="polite" testID="search-summary">
          <Text variant="meta">{summary(state, hits, names.length)}</Text>
        </View>
      </ScreenReaderOnly>
      {nothing ? (
        oneChat ? (
          <Words
            level={level}
            title={`Nothing for “${words}”`}
            line="Check the spelling, or try another word from the message."
          />
        ) : (
          <Words level={level} title={`Nothing for “${words}”`} line="Check the spelling, or try a name.">
            <Fact icon="eye">Search only looks in chats you can open right now.</Fact>
            <Shown part="words:rooms">
              <Fact icon="house">Messages in rooms aren’t searched yet.</Fact>
            </Shown>
          </Words>
        )
      ) : (
        <>
          <ScreenReaderOnly>
            <Text variant="title" heading={level}>
              {oneChat ? 'Search this chat' : 'Search Talk'}
            </Text>
          </ScreenReaderOnly>
          <FoundGroup label={heading} count={String(names.length)} level={below} rows={shown} />
          {shown.length === names.length ? null : (
            <View style={styles.more}>
              <TalkButton label={`Show all ${String(names.length)}`} quiet onPress={() => setAll(words)} />
            </View>
          )}
          {reading ? (
            <View style={styles.quiet}>
              <FadeIn delay={SLOW_MS}>
                <Text variant="notice" color={theme.textQuiet}>
                  Looking through your chats…
                </Text>
              </FadeIn>
            </View>
          ) : unread ? (
            <Trouble
              title="Couldn’t look through all your chats"
              line="A name can be missing. Check your connection, then try again."
              onAgain={lists.again}
            />
          ) : null}
          {phase === 'too_slow' ? (
            <Trouble
              title="That took too long"
              line="Type a longer word, or one more, and try again."
              onAgain={search.again}
            />
          ) : phase === 'failed' ? (
            <Trouble
              title="Couldn’t search your messages"
              line="Check your connection, then try again."
              onAgain={search.again}
            />
          ) : hits.length > 0 ? (
            <FoundGroup
              label={oneChat ? 'In this chat' : 'Messages'}
              count={`${String(hits.length)}${hasMore ? '+' : ''}`}
              level={below}
              rows={hits.map((hit) => ({
                key: hit.messageId,
                row: <Hit hit={hit} words={state.words ?? words} now={now} oneChat={oneChat} />,
              }))}
            />
          ) : phase === 'ready' && hasMore ? null : (
            <View style={styles.quiet}>
              {phase === 'ready' ? (
                <Text variant="notice" color={theme.textQuiet}>{`No messages with “${words}”.`}</Text>
              ) : (
                <FadeIn delay={SLOW_MS}>
                  <Text variant="notice" color={theme.textQuiet}>
                    Looking through your messages…
                  </Text>
                </FadeIn>
              )}
            </View>
          )}
          {hasMore ? (
            <View style={styles.more}>
              {state.moreFailed ? (
                <Text variant="notice" color={theme.danger}>
                  The next messages didn’t come.
                </Text>
              ) : null}
              <Button
                label={state.moreFailed ? 'Try again' : 'Show more messages'}
                surface={theme.surface}
                busy={state.loadingMore}
                busyLabel="Loading"
                onPress={() => void search.more()}
              />
            </View>
          ) : null}
          <Fact icon="shield">{NOT_KEPT}</Fact>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grows: { flex: 1 },
  words: { gap: spacing[2], paddingTop: spacing[9] },
  fact: { flexDirection: 'row', gap: 10, paddingTop: spacing['3.5'] },
  trouble: { alignItems: 'flex-start', gap: spacing[2], paddingTop: spacing[6], paddingBottom: spacing[2] },
  quiet: { minHeight: 44, paddingTop: spacing[5] },
  more: { alignItems: 'flex-start', gap: spacing[2], paddingTop: spacing[4] },
});
