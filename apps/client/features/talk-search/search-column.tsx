import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import type { TalkSearch } from '@knowscroll/client-core';
import { spacing } from '@knowscroll/design-tokens';
import type { TalkLists } from '../conversations/talk-list';
import { SearchBar } from './search-bar';
import { SearchResults } from './search-results';

/** A search in Talk's column: the field where "Talk" was, and the results in place of the list. They scroll under it. */
export function SearchColumn({
  search,
  lists,
  page,
  scrolled,
  justOpened,
  onClose,
}: {
  readonly search: TalkSearch;
  readonly lists: TalkLists;
  /** The column is Talk's own page, not the side of a chat. */
  readonly page: boolean;
  /** Where the results were scrolled to on the page before: every chat is a page of its own. */
  readonly scrolled: { y: number };
  /** It began here, so the cursor goes into the field. */
  readonly justOpened: boolean;
  readonly onClose: () => void;
}) {
  const results = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (scrolled.y > 0) results.current?.scrollTo({ y: scrolled.y, animated: false });
  }, [scrolled]);
  return (
    <>
      <View style={styles.top}>
        <SearchBar short search={search} lists={lists} autoFocus={justOpened} onClose={onClose} />
      </View>
      <ScrollView
        ref={results}
        contentContainerStyle={styles.results}
        onScroll={(event) => {
          scrolled.y = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={100}
        testID="search-results"
      >
        <SearchResults lists={lists} search={search} level={page ? 1 : 2} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', paddingHorizontal: 22, paddingTop: spacing[6] },
  results: { paddingHorizontal: 26, paddingBottom: spacing[8] },
});
