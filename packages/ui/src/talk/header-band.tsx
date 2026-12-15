import { useId } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTalkTheme } from './talk-theme';

/** The band is this strong for this much of its height, then fades away. */
const STRENGTH = 0.86;
const WHOLE = 0.42;

/**
 * What a chat scrolls under at its top: the ground's own colour, fading away towards the messages, so the header needs no
 * edge and no bar. The web blurs what goes under it too. Give it its place; it draws nothing a finger can touch.
 */
export function HeaderBand({ style }: { readonly style: ViewStyle }) {
  const [colour] = useTalkTheme().ground;
  // On the web a gradient's name is shared by the whole page, so each drawing has its own.
  const id = `band-${useId().replace(/[^\w-]/g, '')}`;
  return (
    <View pointerEvents="none" aria-hidden style={style} testID="header-band">
      {blurUnder === null ? null : <View style={[StyleSheet.absoluteFill, blurUnder]} />}
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colour} stopOpacity={STRENGTH} />
            <Stop offset={WHOLE} stopColor={colour} stopOpacity={STRENGTH} />
            <Stop offset="1" stopColor={colour} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const blurUnder =
  Platform.OS === 'web'
    ? ({
        backdropFilter: 'blur(14px)',
        maskImage: 'linear-gradient(#000 48%, transparent)',
        WebkitMaskImage: 'linear-gradient(#000 48%, transparent)',
      } as ViewStyle)
    : null;
