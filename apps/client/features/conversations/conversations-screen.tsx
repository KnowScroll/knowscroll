import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { spacing } from '@knowscroll/design-tokens';
import { StateBlock, TalkGround, Text, useDisplay, useTalkTheme } from '@knowscroll/ui';
import { useDocumentTitle } from '../../platform/document-title';
import { useAccountScopeIfPresent } from '../../providers/account-scope';
import { ScreenFrame } from '../shell/screen-frame';
import { SearchButton } from '../talk-search/search-button';
import { useStartSearch } from '../talk-search/use-start-search';
import { PlanetDisc } from '../universe/dial/dial-art';
import { EmptyTalk } from './empty-talk-screen';
import { StartButton, useStartSomething, type StartSomething } from './start-something';
import { TalkColumn } from './talk-inbox-pane';
import { TalkList, useTalkLists, type TalkLists } from './talk-list';
import { useTalkListLook } from './talk-list-look';

interface TalkProps {
  readonly scope: AccountScope;
  readonly lists: TalkLists;
  readonly start: StartSomething;
}

/** Talk on a phone and a tablet: the list is the page. */
function TalkPage({ scope, lists, start }: TalkProps) {
  const look = useTalkListLook();
  const startSearch = useStartSearch(scope, false);
  return (
    <ScreenFrame
      tone={look.tone}
      backdrop={<TalkGround />}
      title="Talk"
      bodyOffset={spacing[2]}
      trailing={
        <View style={styles.buttons}>
          <SearchButton onPress={() => startSearch()} />
          <StartButton start={start} />
        </View>
      }
    >
      <TalkList scope={scope} lists={lists} empty={<EmptyTalk start={start} />} />
    </ScreenFrame>
  );
}

/** Talk on a desktop (D03): the list is the first column, as it is beside an open chat, and the rest waits for one. */
function TalkDesktop({ scope, lists, start }: TalkProps) {
  const look = useTalkListLook();
  useDocumentTitle('Talk');
  useFocusEffect(useCallback(() => setStatusBarStyle(look.dark ? 'light' : 'dark'), [look.dark]));
  return (
    <View style={styles.desktop}>
      <TalkGround />
      <View role="main" style={styles.columns}>
        <TalkColumn page scope={scope} lists={lists} start={start} />
        <View style={styles.beside}>
          {lists.state === 'ready' ? <PickOne /> : lists.state === 'empty' ? <EmptyTalk start={start} /> : null}
        </View>
      </View>
    </View>
  );
}

function PickOne() {
  const theme = useTalkTheme();
  return (
    <View style={styles.pick}>
      <View aria-hidden>
        <PlanetDisc planet={{ type: 'ocean', hueShift: 0, rings: false }} size={92} />
      </View>
      <Text variant="heading" heading={2} color={theme.text} align="center">
        Pick a conversation
      </Text>
      <Text variant="bodyS" color={theme.textQuiet} align="center">
        It opens here, beside the list.
      </Text>
    </View>
  );
}

/** A signed-in person's Talk: the list, and one + for everything that begins here (D-506). */
function SignedInTalk({ scope, desktop }: { readonly scope: AccountScope; readonly desktop: boolean }) {
  const lists = useTalkLists(scope);
  const start = useStartSomething(scope);
  const Talk = desktop ? TalkDesktop : TalkPage;
  return (
    <>
      <Talk scope={scope} lists={lists} start={start} />
      {start.sheets}
    </>
  );
}

/**
 * C01: Talk, the inbox of real conversations. Reading or opening it records nothing about anyone. From 1024 px (D03)
 * the list has the rest of the window beside it, where a chosen conversation opens; until one is chosen it says so.
 */
export function ConversationsScreen() {
  const { state, manager } = useAccountScopeIfPresent();
  const desktop = useDisplay().breakpoint === 'desktop';
  const look = useTalkListLook();
  if (state.status === 'signed_in') return <SignedInTalk scope={state.scope} desktop={desktop} />;
  return (
    <ScreenFrame tone={look.tone} backdrop={<TalkGround />} title="Talk" bodyOffset={spacing[3]}>
      {state.status === 'unavailable' && manager !== undefined ? (
        <StateBlock
          tone={look.tone}
          title="Can’t reach your account"
          body="Reconnect to see your conversations."
          actions={[
            {
              label: 'Reconnect',
              onPress: () => {
                void manager.refresh();
              },
            },
          ]}
        />
      ) : (
        // Signed out there is nothing to list: the same first-visit screen, whose actions lead on.
        <EmptyTalk />
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', gap: spacing[2] },
  desktop: { flex: 1 },
  columns: { flex: 1, minHeight: 0, flexDirection: 'row' },
  beside: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', padding: spacing[8] },
  pick: { alignItems: 'center', gap: spacing[3] },
});
