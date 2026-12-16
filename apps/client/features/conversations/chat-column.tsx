import { createContext, useContext, useRef, type RefObject } from 'react';
import { View, type HostInstance, type ViewProps } from 'react-native';
import { useDisplay } from '@knowscroll/ui';

const Column = createContext<RefObject<HostInstance | null> | undefined>(undefined);

/** The chat itself, without the list and the panel a desktop shows beside it. Holding a message dims only this. */
export function ChatColumn(props: ViewProps) {
  const column = useRef<HostInstance>(null);
  const beside = useDisplay().breakpoint === 'desktop';
  return (
    <Column.Provider value={beside ? column : undefined}>
      <View {...props} ref={column} collapsable={false} />
    </Column.Provider>
  );
}

/** The chat's column, where it does not fill the window. */
export const useChatColumn = () => useContext(Column);
