import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { borderWidth, spacing } from '@knowscroll/design-tokens';
import { Text, useTalkTheme } from '@knowscroll/ui';
import { useColumnSearch } from '../talk-search/column-search';
import { SearchButton } from '../talk-search/search-button';
import { SearchColumn } from '../talk-search/search-column';
import { useStartSearch } from '../talk-search/use-start-search';
import { HideListButton } from './hide-list-button';
import { useListBeside } from './list-beside';
import { StartButton, useStartSomething, type StartSomething } from './start-something';
import { LIST_COLUMN_WIDTH } from './talk-columns';
import { TalkList, useTalkLists, type TalkLists } from './talk-list';

/**
 * Talk's list as the first column of a desktop: the title, search, the + and the rows, which scroll by themselves. While
 * somebody searches, the results stand in its place, also beside the chats that are opened from them (D-511).
 */
export function TalkColumn({
  scope,
  lists,
  start,
  currentId,
  page = false,
}: {
  readonly scope: AccountScope;
  readonly lists: TalkLists;
  readonly start: StartSomething;
  readonly currentId?: string | undefined;
  /** It is Talk's own page: "Talk" is the page's heading. Beside a chat, the chat's name is. */
  readonly page?: boolean;
}) {
  const theme = useTalkTheme();
  const { search, close, scrolledTo, noteScrolled } = useColumnSearch(scope);
  const startSearch = useStartSearch(scope, true);
  const { justNow, hide } = useListBeside();
  const back = justNow === 'show';
  // What is different from when this page opened began, or ended, here: then the keyboard's focus goes along.
  const [shown, setShown] = useState({ search, changes: 0 });
  if (shown.search !== search) setShown({ search, changes: shown.changes + 1 });
  return (
    <View
      role={page ? undefined : 'complementary'}
      aria-label={page ? undefined : 'Conversations'}
      style={[styles.column, { borderRightColor: theme.line }]}
    >
      {search !== undefined ? (
        <SearchColumn
          key={shown.changes}
          search={search}
          lists={lists}
          page={page}
          scrolledTo={scrolledTo}
          noteScrolled={noteScrolled}
          justOpened={shown.changes > 0 || back}
          onClose={close}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.top}>
            <Text variant="heading" heading={page ? 1 : 2} color={theme.text} style={styles.title}>
              Talk
            </Text>
            {page ? null : <HideListButton onPress={hide} justShown={back && shown.changes === 0} />}
            <SearchButton onPress={() => startSearch()} justClosed={shown.changes > 0} />
            <StartButton start={start} />
          </View>
          <TalkList
            scope={scope}
            lists={lists}
            currentId={currentId}
            level={page ? 2 : 3}
            // On Talk's own page the room beside the column says it, with the ways to begin.
            empty={
              page ? null : (
                <Text variant="notice" color={theme.textQuiet} style={styles.empty}>
                  No chats yet
                </Text>
              )
            }
          />
        </ScrollView>
      )}
    </View>
  );
}

/**
 * The list beside an open conversation (from 1024 px) or thread (from 1280 px, D-327), with the open one marked (D03, T3).
 */
export function TalkInboxPane({
  scope,
  currentId,
}: {
  readonly scope: AccountScope;
  readonly currentId?: string | undefined;
}) {
  const lists = useTalkLists(scope);
  const start = useStartSomething(scope);
  return (
    <>
      <TalkColumn scope={scope} lists={lists} start={start} currentId={currentId} />
      {start.sheets}
    </>
  );
}

const styles = StyleSheet.create({
  column: { width: LIST_COLUMN_WIDTH, borderRightWidth: borderWidth.hairline },
  content: { paddingHorizontal: 26, paddingTop: 26, paddingBottom: spacing[8] },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginHorizontal: -spacing[1] },
  title: { flex: 1 },
  empty: { paddingTop: spacing[5] },
});
