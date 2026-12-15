import { ScrollView, StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { borderWidth, layout, spacing } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import { PANE_LIST_WIDTH, TalkList } from './conversations-screen';
import { StartButton, useStartSomething } from './start-something';
import { useTalkListLook } from './talk-list-look';

/**
 * Talk's list as the first column beside an open conversation or thread (D03, T3): the title and the grouped list
 * with the open one marked. From 1024 px a conversation and a thread both keep it, so moving between them never
 * loses the list.
 */
export function TalkInboxPane({
  scope,
  currentId,
}: {
  readonly scope: AccountScope;
  readonly currentId?: string | undefined;
}) {
  const look = useTalkListLook();
  const start = useStartSomething(scope);
  return (
    <View role="complementary" aria-label="Conversations" style={[styles.inbox, { borderRightColor: look.rule }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <Text variant="title" heading={2} color={look.text}>
            Talk
          </Text>
          <StartButton start={start} />
        </View>
        <TalkList scope={scope} currentId={currentId} start={start} />
      </ScrollView>
      {start.sheets}
    </View>
  );
}

const styles = StyleSheet.create({
  inbox: {
    width: PANE_LIST_WIDTH + 2 * layout.gutter,
    borderRightWidth: borderWidth.hairline,
  },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[3] },
  content: { padding: layout.gutter, gap: spacing[3] },
});
