import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createMessageBanners,
  createNoticeBanner,
  markNoticesRead,
  type AccountScope,
  type Banner,
  type BannerPlace,
  type MessageBanner,
} from '@knowscroll/client-core';
import type { Notice, NoticeKind } from '@knowscroll/contracts';
import { useAppInFront } from '../../platform/use-app-in-front';
import { useDevicePreferences } from '../../providers/device-preferences';
import { useShows } from '../access/shown';
import { useTalkInbox } from '../conversations/use-talk-inbox';
import { useThreadInbox } from '../threads/use-thread-inbox';
import { useNotices } from './use-notices';

/** What a list has, once it has been read. A read that failed says nothing, and an empty list is not what it means. */
const heard = <T>(list: { readonly items: readonly T[]; readonly loading: boolean; readonly failed: boolean }) =>
  list.loading || (list.failed && list.items.length === 0) ? undefined : list.items;

/**
 * What waits for its banner, from the same reads Talk makes (D-508): the messages of chats and threads, mentions in rooms
 * and invitations to them. The two switches of this device are apart: "Chat banners" is for messages and mentions, "Room
 * invites" for invitations.
 */
export function useBanners(
  scope: AccountScope,
  place: BannerPlace,
): {
  readonly notice: Notice | undefined;
  readonly messages: readonly MessageBanner[];
  /** It was opened, put away, or has had its time. */
  readonly over: (banner: Banner) => void;
} {
  const { chatBanners, inviteBanners } = useDevicePreferences().preferences;
  const shows = useShows();
  const inbox = heard(useTalkInbox(scope));
  const inThreads = heard(useThreadInbox(scope));
  const chats = shows('read:chats') ? inbox : 'gone';
  const threads = shows('read:threads') ? inThreads : 'gone';
  const noticesRead = useNotices(scope).data;
  const notices = shows('read:notices') ? noticesRead : 'gone';
  const [queue] = useState(() => ({ notices: createNoticeBanner(), messages: createMessageBanners() }));
  // Coming back to the app looks again: a message that was new when the person went away may not be new any more.
  useAppInFront();
  // Both queues are outside React's state: this counts what is taken out of them, so that they are read again.
  const [, setTaken] = useState(0);
  const kinds = useMemo(
    (): readonly NoticeKind[] => [
      ...(chatBanners ? (['mention'] as const) : []),
      ...(inviteBanners ? (['match_invite'] as const) : []),
    ],
    [chatBanners, inviteBanners],
  );
  useReadMentionsHere(scope, notices === 'gone' ? undefined : notices, place.open);
  return {
    // Nothing read yet: the first read says what was already waiting, and that is not news.
    notice: notices === undefined ? undefined : queue.notices.observe(notices, place.open, kinds),
    messages: queue.messages.observe({ chats, threads, place, on: chatBanners }),
    over: (banner) => {
      if (banner.kind === 'notice') queue.notices.close(banner.notice.noticeId);
      else if (banner.kind === 'message') queue.messages.done(banner.message.chatId);
      else for (const message of banner.messages) queue.messages.done(message.chatId);
      setTaken((count) => count + 1);
    },
  };
}

/** A mention in the room the person is in is read by their being there. Each is tried once, so a refusal cannot loop. */
function useReadMentionsHere(scope: AccountScope, notices: readonly Notice[] | undefined, open: string | undefined) {
  const tried = useRef(new Set<string>());
  useEffect(() => {
    if (notices === undefined || open === undefined) return;
    const here = notices.filter(
      (notice) =>
        notice.kind === 'mention' &&
        notice.readAt === undefined &&
        notice.room.roomId === open &&
        !tried.current.has(notice.noticeId),
    );
    if (here.length === 0) return;
    for (const notice of here) tried.current.add(notice.noticeId);
    void markNoticesRead(scope, { kind: 'room', roomId: open }).catch(() => undefined);
  }, [notices, open, scope]);
}
