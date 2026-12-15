import { ScrollView, StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { borderWidth, spacing } from '@knowscroll/design-tokens';
import { Text, useTalkTheme } from '@knowscroll/ui';
import { StartButton, useStartSomething, type StartSomething } from './start-something';
import { LIST_COLUMN_WIDTH } from './talk-columns';
import { TalkList, useTalkLists, type TalkLists } from './talk-list';

/** Talk's list as the first column of a desktop: the title, the + and the rows, which scroll by themselves. */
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
  return (
    <View
      role={page ? undefined : 'complementary'}
      aria-label={page ? undefined : 'Conversations'}
      style={[styles.column, { borderRightColor: theme.line }]}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <Text variant="heading" heading={page ? 1 : 2} color={theme.text}>
            Talk
          </Text>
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
    </View>
  );
}

/**
 * The list beside an open conversation or thread (D03, T3), with the open one marked. From 1024 px a conversation and a
 * thread both keep it, so moving between them never loses the list.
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
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -spacing[1] },
  empty: { paddingTop: spacing[5] },
});
