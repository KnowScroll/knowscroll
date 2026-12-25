import { Platform, type ViewStyle } from 'react-native';
import { universe } from '@knowscroll/design-tokens';

/** Glass blurs what is behind it on the web; elsewhere the fill alone is drawn. */
export const glassBlur = (): ViewStyle =>
  Platform.OS === 'web'
    ? ({
        backdropFilter: `blur(${String(universe.glass.blur)}px) saturate(${String(universe.glass.saturate)})`,
      } as ViewStyle)
    : {};
