import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';

/** A message that a search found, on its way to the chat it is in. */
export interface FoundMessage {
  readonly chatId: string;
  readonly messageId: string;
  readonly sequence: number;
  /** A place in the chat's history a little after it. */
  readonly around: string;
  /** What was searched for. It is marked in the message, and it is never in an address. */
  readonly words: string;
}

/** A page that shows this long after the press was opened by something else. On a slow connection a page takes its time. */
const FRESH_MS = 10_000;
let pressed: { readonly found: FoundMessage; readonly at: number } | undefined;

/**
 * Call it as a result opens the page of its chat: that page opens at the message. False when that page is on its way already,
 * because the result was pressed twice.
 */
export function opensAtFound(found: FoundMessage): boolean {
  const now = Date.now();
  if (pressed?.found.messageId === found.messageId && now - pressed.at < FRESH_MS) return false;
  pressed = { found, at: now };
  return true;
}

interface FoundHere {
  /** The chat this page is of. */
  readonly chatId: string;
  /** The message the chat stands at, until the person goes back to the latest. */
  readonly found: FoundMessage | undefined;
  /** They have been at the newest message since: what is there counts as read again. */
  readonly latestSeen: boolean;
  /** A result was pressed beside this chat, which is open already. */
  readonly show: (found: FoundMessage) => void;
  readonly sawLatest: () => void;
  readonly backToLatest: () => void;
}
const Found = createContext<FoundHere | undefined>(undefined);

/** Nothing where there is no chat: on Talk's own page and on the search page. */
export const useFoundHere = (): FoundHere | undefined => use(Found);

/** For the page of one chat: which found message it stands at (D-511). Its results can be beside it, so they share this. */
export function FoundInChat({ chatId, children }: { readonly chatId: string; readonly children: ReactNode }) {
  const [state, setState] = useState<{ readonly found: FoundMessage | undefined; readonly latestSeen: boolean }>(
    () => ({
      found: pressed?.found.chatId === chatId && Date.now() - pressed.at < FRESH_MS ? pressed.found : undefined,
      latestSeen: false,
    }),
  );
  // One press opens one page.
  useEffect(() => {
    pressed = undefined;
  }, []);
  const here = useMemo<FoundHere>(
    () => ({
      chatId,
      found: state.found?.chatId === chatId ? state.found : undefined,
      latestSeen: state.latestSeen,
      // A new object each time, so that the same result can be pressed twice.
      show: (found) => setState({ found: { ...found }, latestSeen: false }),
      sawLatest: () => setState((now) => (now.latestSeen ? now : { ...now, latestSeen: true })),
      backToLatest: () => setState({ found: undefined, latestSeen: true }),
    }),
    [chatId, state],
  );
  return <Found.Provider value={here}>{children}</Found.Provider>;
}

/**
 * Whether what is new in this chat may not count as read: the chat stands at a message from a search, and the person has not
 * been at its end since. The other person can be shown how far somebody read (D-066), and that has to be true.
 */
export function useStandsBack(): boolean {
  const here = useFoundHere();
  return here?.found !== undefined && !here.latestSeen;
}
