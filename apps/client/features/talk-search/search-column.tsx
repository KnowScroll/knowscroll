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
  scrolledTo,
  noteScrolled,
  justOpened,
  onClose,
}: {
  readonly search: TalkSearch;
  readonly lists: TalkLists;
  /** The column is Talk's own page, not the side of a chat. */
  readonly page: boolean;
  /** Where the results were scrolled to on the page before. */
  readonly scrolledTo: () => number;
  readonly noteScrolled: (y: number) => void;
  /** It began here, so the cursor goes into the field. */
  readonly justOpened: boolean;
  readonly onClose: () => void;
}) {
  const results = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    const y = scrolledTo();
    if (y > 0) results.current?.scrollTo({ y, animated: false });
  }, [scrolledTo]);
  const onKeyDown = (event: { nativeEvent?: { key?: string } }) => {
    if (event.nativeEvent?.key === 'Escape') onClose();
  };
  return (
    <>
      <View style={styles.top}>
        <SearchBar short search={search} lists={lists} autoFocus={justOpened} onClose={onClose} />
      </View>
      <ScrollView
        ref={results}
        contentContainerStyle={styles.results}
        onScroll={(event) => noteScrolled(event.nativeEvent.contentOffset.y)}
        scrollEventThrottle={100}
        // As in the field: Escape closes the search from its results too.
        {...{ onKeyDown }}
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
