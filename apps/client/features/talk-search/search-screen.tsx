import { useFocusEffect, useRouter } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope, TalkSearch } from '@knowscroll/client-core';
import { layout, spacing } from '@knowscroll/design-tokens';
import { PressScale, Text, useDisplay, useFocusRing, useTalkTheme } from '@knowscroll/ui';
import { useDocumentTitle } from '../../platform/document-title';
import { useAccountScopeIfPresent } from '../../providers/account-scope';
import { ConversationsScreen } from '../conversations/conversations-screen';
import { useTalkLists } from '../conversations/talk-list';
import { useTalkListLook } from '../conversations/talk-list-look';
import { TalkFrame } from '../shell/talk-frame';
import { useColumnSearch } from './column-search';
import { SearchBar } from './search-bar';
import { SearchResults } from './search-results';
import { newSearch } from './use-start-search';

/** Searching on a phone and a tablet: a page of its own. */
function SearchPage({ scope, search }: { readonly scope: AccountScope; readonly search: TalkSearch }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const lists = useTalkLists(scope);
  const look = useTalkListLook();
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  useDocumentTitle('Search Talk');
  useFocusEffect(useCallback(() => setStatusBarStyle(look.dark ? 'light' : 'dark'), [look.dark]));
  return (
    <TalkFrame>
      <View style={[styles.page, { paddingTop: insets.top }]}>
        <View style={styles.top}>
          <SearchBar search={search} lists={lists} autoFocus />
          <PressScale
            {...focus.props}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/conversations'))}
            testID="search-cancel"
            style={[styles.cancel, focus.style]}
          >
            <Text variant="ui" color={theme.text}>
              Cancel
            </Text>
          </PressScale>
        </View>
        <ScrollView
          style={styles.page}
          contentContainerStyle={[styles.results, { paddingBottom: insets.bottom + spacing[8] }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          testID="search-results"
        >
          <SearchResults lists={lists} search={search} level={1} />
        </ScrollView>
      </View>
    </TalkFrame>
  );
}

/** A desktop has the search in Talk's column: what was typed goes there, and this page makes room for Talk. */
function ToColumn({ scope, search }: { readonly scope: AccountScope; readonly search: TalkSearch }) {
  const router = useRouter();
  const { open } = useColumnSearch(scope);
  useEffect(() => {
    open(search);
    router.replace('/conversations');
  }, [open, router, search]);
  return null;
}

function Search({ scope, within }: { readonly scope: AccountScope; readonly within: string | undefined }) {
  const [search] = useState(() => newSearch(scope, within));
  const desktop = useDisplay().breakpoint === 'desktop';
  const { get } = useColumnSearch(scope);
  // Once the page is left nothing more is asked, unless the search went on in Talk's column.
  useEffect(
    () => () => {
      if (get() !== search) search.stop();
    },
    [get, search],
  );
  return desktop ? <ToColumn scope={scope} search={search} /> : <SearchPage scope={scope} search={search} />;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `/conversations/search`: names and messages, all of Talk or one chat (D-511). Somebody signed out has nothing to search. */
export function SearchScreen({ within }: { readonly within?: string | undefined }) {
  const { state } = useAccountScopeIfPresent();
  if (state.status !== 'signed_in') return <ConversationsScreen />;
  return <Search scope={state.scope} within={within !== undefined && UUID.test(within) ? within : undefined} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['0.5'],
    width: '100%',
    maxWidth: layout.measureDesktop,
    paddingLeft: spacing['3.5'],
    paddingRight: spacing[2],
    paddingTop: 22,
    paddingBottom: spacing[2],
  },
  cancel: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing[3], borderRadius: 22 },
  results: { width: '100%', maxWidth: layout.measureDesktop, paddingHorizontal: layout.gutter },
});
