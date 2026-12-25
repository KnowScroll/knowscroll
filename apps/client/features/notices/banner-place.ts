import type { BannerPlace } from '@knowscroll/client-core';
import type { Breakpoint } from '@knowscroll/design-tokens';
import { threadHasList } from '../conversations/talk-columns';

const ID = '([0-9a-f-]{36})';
/** A chat and a thread are open on their own page only: what is read over a thread hides it. A room is open on all of its pages. */
const CHAT = new RegExp(`^/conversations/${ID}/?$`, 'i');
const THREAD = new RegExp(`^/threads/${ID}/?$`, 'i');
const ROOM = new RegExp(`^/rooms/${ID}(?:/|$)`, 'i');
const TALK = /^\/conversations(?:\/|$)/i;
const LIST = /^\/conversations\/?$/i;

/** Where the person is, from the page's address, how wide the window is, and whether a Scroll is being read (D-508). */
export function bannerPlace(
  pathname: string,
  {
    breakpoint,
    width,
    reading,
    listHidden,
  }: {
    readonly breakpoint: Breakpoint;
    readonly width: number;
    readonly reading: boolean;
    /** The person put the list beside a chat away (#1055). */
    readonly listHidden: boolean;
  },
): BannerPlace {
  const thread = THREAD.exec(pathname)?.[1];
  // Talk's list is the page, or stands beside the chat.
  const beside = thread === undefined ? breakpoint === 'desktop' && TALK.test(pathname) : threadHasList(width);
  const list = LIST.test(pathname) || (beside && !listHidden);
  return {
    open: (thread ?? CHAT.exec(pathname)?.[1] ?? ROOM.exec(pathname)?.[1])?.toLowerCase(),
    list,
    reading,
  };
}
