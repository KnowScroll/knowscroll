import { createContext, useContext, useMemo, useState } from 'react';
import { useDevicePreferences } from '../../providers/device-preferences';
import type { ChatHeaderProps } from './chat-header';

/** Talk's list beside an open chat on a desktop, which a person can put away on this device (#1055). */
interface ListBeside {
  readonly hidden: boolean;
  /** It was put away or brought back on this very page: then the keyboard's focus goes along with the button. */
  readonly moved: boolean;
  readonly hide: () => void;
  readonly show: () => void;
}

const nothing = () => undefined;
/** Where the list is the page itself, it is always there. */
const ListBesideContext = createContext<ListBeside>({ hidden: false, moved: false, hide: nothing, show: nothing });
export const ListBesideProvider = ListBesideContext.Provider;
export const useListBeside = (): ListBeside => useContext(ListBesideContext);

/** What the page of a chat gives to everything in it. */
export function useListBesideHere(): ListBeside {
  const { preferences, update } = useDevicePreferences();
  const hidden = preferences.chatListHidden;
  const [moved, setMoved] = useState(false);
  return useMemo(() => {
    const turn = (chatListHidden: boolean) => () => {
      if (chatListHidden === hidden) return;
      setMoved(true);
      update({ chatListHidden });
    };
    return { hidden, moved, hide: turn(true), show: turn(false) };
  }, [hidden, moved, update]);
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
  const { hidden, moved, show } = useListBeside();
  if (!hasList) return { waiting, onPress: goBack };
  return hidden ? { waiting, onPress: show, to: 'list', justNow: moved } : undefined;
}
