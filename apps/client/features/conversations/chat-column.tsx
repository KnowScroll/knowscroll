import { createContext, useContext, useRef, type RefObject } from 'react';
import { View, type HostInstance, type ViewProps } from 'react-native';
import { useDisplay, useFocusOnMount } from '@knowscroll/ui';

const Column = createContext<RefObject<HostInstance | null> | undefined>(undefined);

/**
 * The chat itself, without the list and the panel a desktop shows beside it. Holding a message dims only this. When
 * `takesFocus` becomes another number it takes the focus, for when the thing that had it is gone.
 */
export function ChatColumn({ takesFocus = 0, ...props }: ViewProps & { readonly takesFocus?: number }) {
  const column = useRef<HostInstance>(null);
  useFocusOnMount(column, takesFocus);
  const beside = useDisplay().breakpoint === 'desktop';
  return (
    <Column.Provider value={beside ? column : undefined}>
      <View {...props} ref={column} collapsable={false} tabIndex={-1} />
    </Column.Provider>
  );
}

/** The chat's column, where it does not fill the window. */
export const useChatColumn = () => useContext(Column);
