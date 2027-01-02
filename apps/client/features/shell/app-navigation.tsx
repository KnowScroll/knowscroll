import { useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { StyleSheet, View } from 'react-native';
import { content, layout, type Breakpoint } from '@knowscroll/design-tokens';
import { destinations, NavRail, TabBar, TalkGround, useDisplay, useTalkTheme, type Destination } from '@knowscroll/ui';
import { useAccountInitial, useAccountScopeIfPresent } from '../../providers/account-scope';
import { useTabs, useTabWaits } from '../access/shown';
import { useTalkInbox } from '../conversations/use-talk-inbox';
import { useIsTabBarAway } from './tab-bar-away';

type NavigationTone = 'paper' | 'space' | 'daylight';

function asDestination(routeName: string | undefined): Destination | null {
  return destinations.find(({ id }) => id === routeName)?.id ?? null;
}

/** Whether this display navigates with a side rail instead of the floating tab bar (V01). */
export function usesRail(breakpoint: Breakpoint): boolean {
  return breakpoint === 'tablet' || breakpoint === 'desktop';
}

/** The rail's width at this size, or 0 where the floating tab bar is used. */
export function railWidth(breakpoint: Breakpoint): number {
  if (breakpoint === 'desktop') return layout.railDesktop;
  if (breakpoint === 'tablet') return layout.railTablet;
  return 0;
}

/** The address of a destination: a real link target on the web (Enter, middle-click, new tab). */
export function destinationHref(destination: Destination): `/${Destination}` {
  return `/${destination}`;
}

/**
 * The tabs navigator's bar, by size (V01): the floating pill on phones (icon-only ≤ 360), the
 * 76 px rail on tablets, the 88 px rail with the account avatar on desktops. The account stack
 * belongs to no tab, so nothing is current there except the rail's avatar.
 */
export function AppNavigation({ state, navigateToTab, insets }: BottomTabBarProps) {
  const { breakpoint } = useDisplay();
  const { state: account } = useAccountScopeIfPresent();
  // Talk shows a dot (never a count) while a friend's message waits.
  const unread = useTalkInbox(account.status === 'signed_in' ? account.scope : undefined).unread;
  const away = useIsTabBarAway();
  const routeName = state.routes[state.index]?.name;
  const active = asDestination(routeName);
  // Talk's navigation stands on Talk's ground: the dark sky, or Daylight (D-154, D-503).
  const talkTone = useTalkTheme().name === 'sky' ? 'space' : 'daylight';
  const waits = useTabWaits();
  const inSpace = routeName === 'universe' || (active !== null && waits(active));
  const tone = inSpace ? 'space' : routeName === 'conversations' ? talkTone : 'paper';
  const select = (destination: Destination) => {
    const route = state.routes.find((candidate) => candidate.name === destination);
    if (route !== undefined) navigateToTab(route.key);
  };

  if (usesRail(breakpoint)) {
    // The rail comes after the screens in the document (tab order: content, then navigation,
    // V01) and is drawn over the left edge, which the screens leave free (`sceneStyle`).
    return (
      <PrimaryRail
        active={active}
        accountCurrent={routeName === 'account'}
        tone={tone}
        mark={inSpace ? 'dot' : 'accent'}
        insets={insets}
        unread={unread}
        onSelect={select}
      />
    );
  }
  if (away) return null;
  return (
    <FloatingTabBar
      active={active}
      onSelect={select}
      tone={tone}
      unread={unread}
      mark={inSpace ? 'glass' : 'accent'}
      insets={insets}
    />
  );
}

/** The phone's floating tab bar in its 96 px slot at the bottom of the screen; tab screens and the visit page share it. */
export function FloatingTabBar({
  active,
  onSelect,
  tone,
  unread,
  mark,
  insets,
}: {
  readonly active: Destination | null;
  readonly onSelect: (destination: Destination) => void;
  readonly tone: NavigationTone;
  readonly unread: boolean;
  readonly mark: 'accent' | 'glass';
  readonly insets: { readonly bottom: number };
}) {
  const tabs = useTabs();
  if (tabs === undefined) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.slot, { height: layout.tabBarSlot + insets.bottom, paddingBottom: insets.bottom }]}
    >
      <TabBar
        items={tabs}
        active={active}
        onSelect={onSelect}
        hrefFor={destinationHref}
        tone={tone}
        unread={unread}
        mark={mark}
      />
    </View>
  );
}

/**
 * The navigation rail of tablets and desktops (V01): the four destinations, and on desktops the
 * account avatar last. Screens outside the tab navigator (a thread, a conversation) draw it too,
 * so the person is never without navigation (D03).
 */
export function PrimaryRail({
  active,
  accountCurrent,
  tone,
  mark = 'accent',
  insets,
  unread,
  onSelect,
}: {
  readonly active: Destination | null;
  readonly accountCurrent: boolean;
  readonly tone: NavigationTone;
  readonly mark?: 'accent' | 'dot';
  readonly insets: { readonly top: number; readonly bottom: number; readonly left: number };
  readonly unread: boolean;
  readonly onSelect: (destination: Destination) => void;
}) {
  const router = useRouter();
  const { breakpoint } = useDisplay();
  const initial = useAccountInitial();
  const tabs = useTabs();
  return (
    <View
      style={[
        styles.rail,
        { width: railWidth(breakpoint) + insets.left, paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
    >
      {tone === 'daylight' ? <TalkGround bare /> : null}
      <NavRail
        items={tabs ?? []}
        active={active}
        onSelect={onSelect}
        hrefFor={destinationHref}
        size={breakpoint === 'desktop' ? 'desktop' : 'tablet'}
        tone={tone}
        mark={mark}
        unread={unread}
        account={{
          onPress: () => router.navigate('/account'),
          href: '/account',
          current: accountCurrent,
          ...(initial === undefined ? {} : { initial }),
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: content.nav,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  slot: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
});
