import { useQuery } from '@tanstack/react-query';
import { usePreventRemove, useRouter } from 'expo-router';
import { useRef, useState, type ReactNode, type Ref } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope } from '@knowscroll/client-core';
import { ADMIN_GROUP_ID, type AccessOverview } from '@knowscroll/contracts';
import { radius, spacing } from '@knowscroll/design-tokens';
import { IconButton, Skeleton, Text, useDisplay, useFocusRing } from '@knowscroll/ui';
import { useDocumentTitle } from '../../platform/document-title';
import { UnansweredScreen } from '../access/unanswered-screen';
import { NotFoundScreen } from '../not-found/not-found-screen';
import { isNotAdmin, overviewQuery } from './access-queries';
import { FeaturesPage } from './features-page';
import { HistoryPage } from './history-page';
import { usePanelLook } from './panel-look';
import { PeoplePage } from './people-page';
import { SaveBar, type Leaving } from './save-bar';
import { useAccessEdit } from './use-access-edit';

const PAGES = [
  { id: 'features', title: 'Features' },
  { id: 'people', title: 'People' },
  { id: 'history', title: 'History' },
] as const;
type PageId = (typeof PAGES)[number]['id'];
const WIDE_FROM = 820;

function Tab({
  title,
  chosen,
  wide,
  place,
  onPress,
}: {
  readonly title: string;
  readonly chosen: boolean;
  readonly wide: boolean;
  readonly place: Ref<HostInstance> | undefined;
  readonly onPress: () => void;
}) {
  const look = usePanelLook();
  const focus = useFocusRing('onLight');
  return (
    <Pressable
      {...focus.props}
      ref={place}
      role="button"
      aria-pressed={chosen}
      onPress={onPress}
      style={[styles.tab, wide ? null : styles.tabShare, chosen ? { backgroundColor: look.chosen } : null, focus.style]}
    >
      <Text variant="rowTitle" color={chosen ? look.onChosen : look.ink} align="center">
        {title}
      </Text>
    </Pressable>
  );
}

/** The page's ground, its Back as every page of the settings has it, and its title. */
function PanelFrame({
  covered = 0,
  tabs,
  children,
}: {
  /** How much of the page the bar covers. */
  readonly covered?: number;
  readonly tabs?: ReactNode;
  readonly children: ReactNode;
}) {
  useDocumentTitle('Who sees what');
  const router = useRouter();
  const look = usePanelLook();
  const insets = useSafeAreaInsets();
  const wide = useDisplay().width > WIDE_FROM;
  const side = wide ? 28 : spacing[4];
  // What the bar covers can be scrolled clear of it, also when the keyboard moves the focus there.
  const below = insets.bottom + covered + spacing[8];
  return (
    <ScrollView
      role="main"
      style={[{ backgroundColor: look.ground }, { scrollPaddingBottom: below } as object]}
      contentContainerStyle={{
        paddingTop: insets.top + (wide ? 26 : spacing[5]),
        paddingBottom: below,
        paddingLeft: side + insets.left,
        paddingRight: side + insets.right,
      }}
      keyboardShouldPersistTaps="handled"
      testID="access-panel"
    >
      <View style={[styles.header, wide ? styles.headerWide : null]}>
        <View style={styles.titleRow}>
          <IconButton
            icon="back"
            label="Back to account"
            // Never on top of this page: an unsaved edit would stay open under the account.
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/account'))}
          />
          <Text variant="displayL" color={look.ink} heading={1} style={styles.title}>
            Who sees what
          </Text>
        </View>
        {tabs}
      </View>
      {children}
    </ScrollView>
  );
}

function Panel({ scope, overview }: { readonly scope: AccountScope; readonly overview: AccessOverview }) {
  const look = usePanelLook();
  const wide = useDisplay().width > WIDE_FROM;
  const [page, setPage] = useState<PageId>('features');
  const [groupId, setGroupId] = useState<string>(ADMIN_GROUP_ID);
  const [covered, setCovered] = useState(0);
  const editing = useAccessEdit(scope, overview);
  const [leaving, setLeaving] = useState<Leaving>();
  // Back inside the app and in the browser asks in the bar; a reload or a closed tab is asked by the browser itself.
  usePreventRemove(editing.unsaved !== undefined, ({ repeat }) => {
    if (editing.unsaved !== undefined) setLeaving({ edit: editing.unsaved, go: repeat });
  });
  /** What had the focus last on the page above the bar. */
  const lastPlace = useRef<HostInstance>(null);
  const tabPlace = useRef<HostInstance>(null);
  return (
    <View style={styles.ground}>
      <View
        style={styles.ground}
        onFocus={({ target }) => {
          lastPlace.current = target as HostInstance;
        }}
      >
        <PanelFrame
          covered={covered}
          tabs={
            <View role="group" aria-label="Pages" style={[styles.tabs, { backgroundColor: look.sunken }]}>
              {PAGES.map(({ id, title }) => (
                <Tab
                  key={id}
                  title={title}
                  chosen={id === page}
                  wide={wide}
                  place={id === page ? tabPlace : undefined}
                  onPress={() => setPage(id)}
                />
              ))}
            </View>
          }
        >
          {page === 'features' ? (
            <FeaturesPage editing={editing} impact={editing.wish?.kind === 'draft' ? editing.impact : []} />
          ) : page === 'people' ? (
            <PeoplePage scope={scope} editing={editing} groupId={groupId} onGroup={setGroupId} />
          ) : (
            <HistoryPage scope={scope} editing={editing} />
          )}
        </PanelFrame>
      </View>
      <SaveBar
        editing={editing}
        ownAccountId={scope.account.accountId}
        leaving={leaving?.edit === editing.unsaved ? leaving : undefined}
        onStay={() => setLeaving(undefined)}
        lastPlace={lastPlace}
        tabPlace={tabPlace}
        onHeight={setCovered}
      />
    </View>
  );
}

/**
 * The admin panel of feature control (#1132, D-522): which part of the app goes to whom, who is in which group, and what was
 * changed. The server decides who may open it and what a save does.
 */
export default function AccessPanel({ scope }: { readonly scope: AccountScope }) {
  const overview = useQuery(overviewQuery(scope));
  if (overview.isError && isNotAdmin(overview.error)) return <NotFoundScreen />;
  if (overview.data !== undefined) return <Panel scope={scope} overview={overview.data} />;
  // `isPaused`: the device is offline, and the question waits for the connection.
  return overview.isError || overview.isPaused ? (
    <UnansweredScreen onRetry={() => void overview.refetch()} />
  ) : (
    <PanelFrame>
      <Skeleton label="Loading who sees what" />
    </PanelFrame>
  );
}

const styles = StyleSheet.create({
  ground: { flex: 1 },
  header: { rowGap: spacing['3.5'], columnGap: spacing[7], marginBottom: spacing[4] },
  headerWide: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 22 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], flexShrink: 1 },
  title: { flexShrink: 1, minWidth: 0 },
  tabs: { flexDirection: 'row', padding: spacing[1], borderRadius: 24 },
  tab: {
    minHeight: 40,
    paddingHorizontal: spacing[4],
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabShare: { flexGrow: 1, paddingHorizontal: spacing['1.5'] },
});
