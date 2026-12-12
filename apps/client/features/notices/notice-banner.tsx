import { usePathname, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createNoticeBanner, markNoticesRead, noticeActorName, type AccountScope } from '@knowscroll/client-core';
import type { Notice } from '@knowscroll/contracts';
import { content, layer, layout, radius, space, spacing } from '@knowscroll/design-tokens';
import { IconButton, Text, useFocusRing } from '@knowscroll/ui';
import { useAccountScopeIfPresent } from '../../providers/account-scope';
import { useDevicePreferences } from '../../providers/device-preferences';
import { PersonAvatar } from '../conversations/person-avatar';
import { discussionHref, roomHref } from '../rooms/room-links';
import { useNotices } from './use-notices';

/**
 * One mention, as a card at the top of the screen (V6_P08): the room and "now", who mentioned the person, and the first words of
 * the message. A tap opens the room at the message; the close button dismisses it. It carries no text of its own beyond the
 * notice's: the quote is the message's own words while the message can still be read.
 */
export function NoticeBanner({
  notice,
  onOpen,
  onClose,
}: {
  readonly notice: Notice;
  readonly onOpen: () => void;
  readonly onClose: () => void;
}) {
  const focus = useFocusRing('onDark');
  const who = noticeActorName(notice);
  return (
    <View style={styles.card} role="status" testID="notice-banner">
      <Pressable
        {...focus.props}
        role="button"
        accessibilityLabel={`Open ${notice.room.name} at the message`}
        onPress={onOpen}
        style={[styles.press, focus.style]}
        testID="notice-open"
      >
        {notice.actor?.kind === 'person' ? (
          <PersonAvatar person={notice.actor} size={36} />
        ) : (
          <View style={styles.face} aria-hidden />
        )}
        <View style={styles.text}>
          <Text variant="monoXs" color={space.label2} numberOfLines={1}>
            {`${notice.room.name} · now`}
          </Text>
          <Text variant="ui" color={space.label}>{`${who} mentioned you`}</Text>
          {notice.preview === undefined ? null : (
            <Text variant="meta" color={space.label2} numberOfLines={2}>
              {`“${notice.preview}”`}
            </Text>
          )}
        </View>
      </Pressable>
      <IconButton icon="close" label="Close" variant="onSpaceDark" size={44} onPress={onClose} testID="notice-close" />
    </View>
  );
}

/** The room a path is inside, if it is one of a room's screens. */
const ROOM_PATH = /^\/rooms\/([0-9a-f-]{36})(?:\/|$)/i;
export const roomOfPath = (pathname: string): string | undefined => ROOM_PATH.exec(pathname)?.[1];

function SignedInBanner({ scope }: { readonly scope: AccountScope }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { preferences } = useDevicePreferences();
  const notices = useNotices(scope);
  const openRoom = roomOfPath(usePathname());
  const [queue] = useState(createNoticeBanner);
  // Closing a banner changes the queue, which is outside React's state: this counts the changes so the next one is read.
  const [closings, setClosings] = useState(0);
  const items = notices.data;
  // Nothing read yet: the first read says what was already waiting, so it must not be mistaken for an arrival.
  const current = useMemo(
    () => (items === undefined ? undefined : queue.observe(items, openRoom)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `closings` only counts the queue's own changes
    [items, openRoom, queue, closings],
  );
  const tried = useRef(new Set<string>());
  useEffect(() => {
    if (items === undefined || openRoom === undefined) return;
    // A mention of the room the person is in is read by their being there. Each notice is tried once, so a refusal cannot loop.
    const here = items.filter(
      (item) =>
        item.kind === 'mention' &&
        item.readAt === undefined &&
        item.room.roomId === openRoom &&
        !tried.current.has(item.noticeId),
    );
    if (here.length === 0) return;
    for (const item of here) tried.current.add(item.noticeId);
    void markNoticesRead(scope, { kind: 'room', roomId: openRoom }).catch(() => undefined);
  }, [items, openRoom, scope]);
  const done = (notice: Notice) => {
    queue.close(notice.noticeId);
    setClosings((count) => count + 1);
    void markNoticesRead(scope, { kind: 'notice', noticeId: notice.noticeId }).catch(() => undefined);
  };
  const showing = preferences.mentionBanners ? current : undefined;
  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + spacing[2] }]} testID="notice-host">
      {showing === undefined ? null : (
        <NoticeBanner
          notice={showing}
          onOpen={() => {
            done(showing);
            router.push(
              showing.discussionId === undefined
                ? roomHref(showing.room.roomId)
                : discussionHref(showing.room.roomId, showing.discussionId),
            );
          }}
          onClose={() => done(showing)}
        />
      )}
    </View>
  );
}

/**
 * The in-app banner for a mention (Rooms v6, #962): wherever the person is in the app, a new unread mention of them in a room they
 * are not in shows once, one at a time. It is never shown inside the room it is about. The device's "Room mentions" switch (Account:
 * Notifications) turns the banner off; the badge in Talk stays. Nothing is shown signed out.
 */
export function NoticeBannerHost() {
  const { state } = useAccountScopeIfPresent();
  if (state.status !== 'signed_in') return null;
  return <SignedInBanner scope={state.scope} />;
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: layout.topControlsInset,
    right: layout.topControlsInset,
    zIndex: layer.toast,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: layout.measureDesktop,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[2],
    paddingVertical: spacing[3],
    paddingLeft: spacing[3],
    paddingRight: spacing[1],
    borderRadius: radius.panel,
    borderWidth: 1,
    borderColor: space.edge,
    backgroundColor: space.s1,
  },
  press: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3], minHeight: 44 },
  face: { width: 36, height: 36, borderRadius: 18, backgroundColor: content.paper },
  text: { flex: 1, gap: spacing['0.5'] },
});
