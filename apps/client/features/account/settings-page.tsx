import { Link, useRouter, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { content, radius, spacing, target } from '@knowscroll/design-tokens';
import { IconButton, Text, useDisplay, useFocusRing } from '@knowscroll/ui';
import { useAccountScope } from '../../providers/account-scope';
import { useShows } from '../access/shown';
import { ScreenFrame } from '../shell/screen-frame';
import { SETTINGS_PAGES, type SettingsPageEntry } from './settings-pages';

/** What the list beside a page marks as open: one of the settings, or the account itself, which is first. */
export type SettingsPageId = 'account' | SettingsPageEntry['id'];

function SettingsLink({ title, href }: { readonly title: string; readonly href: Href }) {
  const focus = useFocusRing('onLight');
  return (
    <Link href={href} asChild>
      <Pressable {...focus.props} accessibilityRole="link" style={{ ...styles.navItem, ...focus.style }}>
        <Text variant="bodyS">{title}</Text>
      </Pressable>
    </Link>
  );
}

const ACCOUNT = { id: 'account', title: () => 'Account', href: '/account' } as const;

/** The settings list beside the cards on desktops (D05 `.sn`); the page being shown is marked. */
export function SettingsNav({ current }: { readonly current: SettingsPageId }) {
  const shows = useShows();
  const { state } = useAccountScope();
  return (
    <View style={styles.nav} role="navigation" aria-label="Settings">
      <Text variant="heading" heading={2}>
        Settings
      </Text>
      {[ACCOUNT, ...SETTINGS_PAGES.filter(({ id }) => shows(`settings:${id}`))].map((page) =>
        page.id === current ? (
          <View key={page.id} aria-current="page" style={[styles.navItem, styles.navCurrent]}>
            <Text variant="bodyS" color={content.paper}>
              {page.title(shows)}
            </Text>
          </View>
        ) : (
          <SettingsLink key={page.id} title={page.title(shows)} href={page.href} />
        ),
      )}
      {state.status === 'signed_in' ? (
        <Text variant="meta" color={content.ink2} style={styles.navNote}>
          Signed in as {state.scope.account.email}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * A page of the settings that is one small form (Appearance, Notifications, Accessibility & playback): a
 * title and a Back to Account on a phone, and the settings list beside the cards on a desktop.
 */
export function SettingsPage({
  title,
  current,
  children,
}: {
  readonly title: string;
  readonly current: SettingsPageId;
  readonly children: ReactNode;
}) {
  const router = useRouter();
  const desktop = useDisplay().breakpoint === 'desktop';
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.navigate('/account');
  };
  return (
    <ScreenFrame
      tone="paper"
      title={title}
      showAccount={false}
      bodyOffset={spacing[5]}
      leading={<IconButton icon="back" label="Back to account" onPress={back} />}
    >
      {desktop ? (
        <View style={styles.desktop}>
          <SettingsNav current={current} />
          <View style={styles.cards}>{children}</View>
        </View>
      ) : (
        <View style={styles.page}>{children}</View>
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing[1], paddingBottom: spacing[8] },
  desktop: { flexDirection: 'row', gap: spacing[8], alignItems: 'flex-start', paddingBottom: spacing[8] },
  nav: { width: 260, gap: spacing[2] },
  navItem: {
    minHeight: target.comfortable,
    paddingHorizontal: spacing[3],
    borderRadius: radius.md,
    justifyContent: 'center',
  },
  navCurrent: { backgroundColor: content.ink },
  navNote: { paddingTop: spacing[4] },
  cards: { flex: 1, minWidth: 0, maxWidth: 640, gap: spacing[1] },
});
