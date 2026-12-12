import { usePathname, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createNoticeBanner, markNoticesRead, noticeBannerView, type AccountScope } from '@knowscroll/client-core';
import type { NoticeKind } from '@knowscroll/contracts';
import type { Notice } from '@knowscroll/contracts';
import { content, layer, layout, radius, space, spacing } from '@knowscroll/design-tokens';
import { IconButton, Text, useFocusRing } from '@knowscroll/ui';
import { useAccountScopeIfPresent } from '../../providers/account-scope';
import { useDevicePreferences } from '../../providers/device-preferences';
import { PersonAvatar } from '../conversations/person-avatar';
import { discussionHref, roomHref } from '../rooms/room-links';
import { useNotices } from './use-notices';

/**
 * One notice, as a card at the top of the screen (V6_P08). A mention says the room and "now", who mentioned the person, and the first
 * words of the message; a tap opens the room at the message. An invitation says "Matched by KnowScroll" and the room the person was
 * matched into; a tap opens Talk, where the invitation card is, never the room, which nobody can see until it opens. The close
 * button dismisses either. It carries no text of its own beyond the notice's (`noticeBannerView`): the quote is the message's own
 * words while the message can still be read, and an invitation holds no reason.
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
  const view = noticeBannerView(notice);
  return (
    <View style={styles.card} role="status" testID="notice-banner">
      <Pressable
        {...focus.props}
        role="button"
        accessibilityLabel={view.action}
        onPress={onOpen}
        style={[styles.press, focus.style]}
        testID="notice-open"
      >
        {view.opens === 'message' && notice.actor?.kind === 'person' ? (
          <PersonAvatar person={notice.actor} size={36} />
        ) : (
          <View style={styles.face} aria-hidden />
        )}
        <View style={styles.text}>
          <Text variant="monoXs" color={space.label2} numberOfLines={1}>
            {view.label}
          </Text>
          <Text variant="ui" color={space.label}>
            {view.lead}
          </Text>
          {view.quote === undefined ? null : (
            <Text variant="meta" color={space.label2} numberOfLines={2}>
              {view.quote}
            </Text>
          )}
        </View>
      </Pressable>
      <IconButton icon="close" label="Close" variant="onSpaceDark" size={44} onPress={onClose} testID="notice-close" />
    </View>
  );
}

/** Talk, where an invitation to a new room waits above the list. */
const TALK_HREF = '/conversations';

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
  // The device's two switches, apart: a kind that is off is never queued, so the other still shows.
  const kinds = useMemo(
    (): readonly NoticeKind[] => [
      ...(preferences.mentionBanners ? (['mention'] as const) : []),
      ...(preferences.inviteBanners ? (['match_invite'] as const) : []),
    ],
    [preferences.mentionBanners, preferences.inviteBanners],
  );
  const showing = useMemo(
    () => (items === undefined ? undefined : queue.observe(items, openRoom, kinds)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `closings` only counts the queue's own changes
    [items, openRoom, queue, closings, kinds],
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
  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + spacing[2] }]} testID="notice-host">
      {showing === undefined ? null : (
        <NoticeBanner
          notice={showing}
          onOpen={() => {
            done(showing);
            // An invitation is answered in Talk; the room it is for cannot be opened yet.
            if (showing.kind === 'match_invite') router.push(TALK_HREF);
            else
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
 * The in-app banner (Rooms v6, #962 and #965): wherever the person is in the app, a new unread mention of them in a room they are not
 * in, or an invitation to a new room they were matched into, shows once, one at a time. It is never shown inside the room it is about.
 * Two device switches (Account: Notifications), apart from each other, turn them off: "Room mentions" (the badge in Talk stays) and
 * "Room invites" (the invitation in Talk stays). Whether a person is told of a match at all is "Tell me when I'm matched", kept on the
 * server: no notice is written when it is off. Nothing is shown signed out.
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
