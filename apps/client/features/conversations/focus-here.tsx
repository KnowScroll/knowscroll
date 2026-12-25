import { useEffect, useRef, type ReactNode } from 'react';
import { Platform, View, type HostInstance, type StyleProp, type ViewStyle } from 'react-native';

const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as ViewStyle) : null;

/**
 * Something that took the place of what the person just pressed. On the web it takes the keyboard's focus, which would
 * be lost with the button that went, so what it holds comes next.
 */
export function FocusHere({
  children,
  style,
  testID,
}: {
  readonly children: ReactNode;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string | undefined;
}) {
  const place = useRef<HostInstance>(null);
  useEffect(() => {
    if (Platform.OS === 'web') place.current?.focus();
  }, []);
  return (
    <View ref={place} tabIndex={-1} style={[style, noOutline]} testID={testID}>
      {children}
    </View>
  );
}
