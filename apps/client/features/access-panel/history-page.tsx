import { useInfiniteQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { spacing } from '@knowscroll/design-tokens';
import { Skeleton, Text } from '@knowscroll/ui';
import { historyQuery } from './access-queries';
import { entryWords, savedBy, whenWords } from './access-words';
import type { AccessEditing } from './use-access-edit';
import { usePanelLook } from './panel-look';
import { NotRead, PanelButton, PanelNote } from './panel-parts';

/** History: what was saved, by whom and when, and the way to put one change back. That is saved in the bar like any other. */
export function HistoryPage({ scope, editing }: { readonly scope: AccountScope; readonly editing: AccessEditing }) {
  const look = usePanelLook();
  const history = useInfiniteQuery(historyQuery(scope));
  const entries = history.data?.pages.flatMap((page) => page.entries);
  // Putting something back would throw away what the admin has not saved.
  const choosing = editing.wish?.kind === 'draft';
  return (
    <>
      {entries === undefined ? (
        history.isError ? (
          <NotRead words="The history could not be read." onRetry={() => void history.refetch()} />
        ) : (
          <Skeleton label="Loading the history" />
        )
      ) : (
        <View role="list" style={[styles.log, { backgroundColor: look.card, borderColor: look.edge }]}>
          {entries.map((entry, index) => {
            const words = entryWords(entry);
            return (
              <View
                key={entry.revision}
                role="listitem"
                style={[styles.entry, index === 0 ? null : { borderTopWidth: 1, borderTopColor: look.line }]}
              >
                <View style={styles.words}>
                  <Text variant="bubble" color={look.ink}>
                    {words}
                  </Text>
                  <Text variant="rowLine" color={look.quiet}>
                    {`${savedBy(entry, scope.account.accountId)}, ${whenWords(entry.savedAt)}`}
                  </Text>
                </View>
                <PanelButton
                  label="Put back"
                  name={`Put back: ${words}`}
                  disabled={choosing || editing.saving}
                  onPress={() => editing.putBack(entry, entries.slice(0, index))}
                />
              </View>
            );
          })}
          {entries.length > 0 ? null : (
            <Text variant="bubble" color={look.quiet} style={styles.none}>
              Nothing was changed yet.
            </Text>
          )}
        </View>
      )}
      {history.hasNextPage ? (
        <View style={styles.more}>
          <PanelButton
            label="Show older changes"
            busy={history.isFetchingNextPage}
            onPress={() => void history.fetchNextPage()}
          />
        </View>
      ) : null}
      {choosing ? <PanelNote>Save or cancel your changes before you put something back.</PanelNote> : null}
      <PanelNote>
        Nothing is deleted when a part is switched off. Messages, places and saved things come back when it is switched
        on.
      </PanelNote>
    </>
  );
}

const styles = StyleSheet.create({
  log: { borderRadius: 24, borderWidth: 1, paddingVertical: spacing['1.5'], paddingHorizontal: 22 },
  entry: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: spacing['1.5'],
    columnGap: spacing[4],
    paddingVertical: spacing['3.5'],
  },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 240 },
  none: { paddingVertical: spacing['3.5'] },
  more: { alignItems: 'flex-start', marginTop: spacing['3.5'] },
});
