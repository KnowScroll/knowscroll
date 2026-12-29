import { useCallback, useState } from 'react';
import { useWindowDimensions, type LayoutChangeEvent, type ViewProps } from 'react-native';

export interface Room {
  readonly width: number;
  readonly height: number;
}

/** The room a part of the screen has. Until it has been measured it is taken to be the whole window. */
export function useRoom(): { readonly room: Room; readonly measure: Pick<ViewProps, 'onLayout'> } {
  const window = useWindowDimensions();
  const [measured, setMeasured] = useState<Room | null>(null);
  const onLayout = useCallback(({ nativeEvent }: LayoutChangeEvent) => {
    const width = Math.round(nativeEvent.layout.width);
    const height = Math.round(nativeEvent.layout.height);
    // A page behind another one has no room at all; it keeps the room it had.
    if (width === 0 || height === 0) return;
    setMeasured((before) => (before?.width === width && before.height === height ? before : { width, height }));
  }, []);
  return { room: measured ?? { width: window.width, height: window.height }, measure: { onLayout } };
}
