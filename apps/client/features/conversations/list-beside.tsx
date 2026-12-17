import { createContext, useContext, useMemo, useState } from 'react';
import { useDevicePreferences } from '../../providers/device-preferences';
import type { ChatHeaderProps } from './chat-header';

/** Talk's list beside an open chat on a desktop, which a person can put away on this device (#1055). */
interface ListBeside {
  readonly hidden: boolean;
  /**
   * What was pressed on this very page: the keyboard's focus goes along, to the button that undoes it. It counts only while
   * the list and the window are as that press left them, so a window that gets wider later never takes the focus.
   */
  readonly justNow: 'hide' | 'show' | undefined;
  readonly hide: () => void;
  readonly show: () => void;
}

const nothing = () => undefined;
/** Where the list is the page itself, it is always there. */
const ListBesideContext = createContext<ListBeside>({
  hidden: false,
  justNow: undefined,
  hide: nothing,
  show: nothing,
});
export const ListBesideProvider = ListBesideContext.Provider;
export const useListBeside = (): ListBeside => useContext(ListBesideContext);

/** What the page of a chat gives to everything in it. */
export function useListBesideHere(
  /** The window has room for the list beside this chat. */
  hasList: boolean,
): ListBeside {
  const { preferences, update } = useDevicePreferences();
  const hidden = preferences.chatListHidden;
  const [last, setLast] = useState<{
    readonly press: ListBeside['justNow'];
    readonly hidden: boolean;
    readonly hasList: boolean;
  }>({ press: undefined, hidden, hasList });
  if (last.hidden !== hidden || last.hasList !== hasList) setLast({ press: undefined, hidden, hasList });
  return useMemo(() => {
    const turn = (press: 'hide' | 'show') => () => {
      const next = press === 'hide';
      if (next === hidden) return;
      setLast({ press, hidden: next, hasList });
      update({ chatListHidden: next });
    };
    return { hidden, justNow: last.press, hide: turn('hide'), show: turn('show') };
  }, [hasList, hidden, last.press, update]);
}

/**
 * The button at the left of a chat's header: the way back to Talk. Where the list stands beside the chat there is nothing to
 * go back to, so no button. Where the person put that list away, the button brings it back.
 */
export function useChatBack(
  waiting: number,
  /** The window has room for the list beside this chat. */
  hasList: boolean,
  goBack: () => void,
): ChatHeaderProps['back'] {
  const { hidden, justNow, show } = useListBeside();
  if (!hasList) return { waiting, onPress: goBack };
  return hidden ? { waiting, onPress: show, to: 'list', justNow: justNow === 'hide' } : undefined;
}
