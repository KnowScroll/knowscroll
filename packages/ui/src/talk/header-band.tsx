import { useId } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTalkTheme } from './talk-theme';

/** The header's band is this strong for this much of its height, then fades away. */
const HEADER = { strength: 0.86, whole: 0.42 };
const FOOT = { strength: 0.94, whole: 0.1 };

/** One colour that fades away, from the top of its place or from the foot. */
function Fade({
  colour,
  from,
  strength,
  whole,
}: {
  readonly colour: string;
  readonly from: 'top' | 'foot';
  readonly strength: number;
  readonly whole: number;
}) {
  // On the web a gradient's name is shared by the whole page, so each drawing has its own.
  const id = `band-${useId().replace(/[^\w-]/g, '')}`;
  return (
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0" y1={from === 'top' ? '0' : '1'} x2="0" y2={from === 'top' ? '1' : '0'}>
          <Stop offset="0" stopColor={colour} stopOpacity={strength} />
          <Stop offset={whole} stopColor={colour} stopOpacity={strength} />
          <Stop offset="1" stopColor={colour} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

/**
 * What a chat scrolls under at its top: the ground's own colour, fading away towards the messages, so the header needs no
 * edge and no bar. The web blurs what goes under it too. Give it its place; it draws nothing a finger can touch.
 */
export function HeaderBand({ style }: { readonly style: ViewStyle }) {
  const [colour] = useTalkTheme().ground;
  return (
    <View pointerEvents="none" aria-hidden style={style} testID="header-band">
      {blurUnder === null ? null : <View style={[StyleSheet.absoluteFill, blurUnder]} />}
      <Fade colour={colour} from="top" {...HEADER} />
    </View>
  );
}

/** How much of the foot of a chat fades. Leave a little less than this free under the last message. */
const FOOT_HEIGHT = 24;

/**
 * The messages fade into the ground at the foot of their list, so the message box under it needs no edge and no bar. It
 * is the last child of the list's frame. Decoration only.
 */
export function FootBand() {
  const colour = useTalkTheme().ground[2];
  return (
    <View pointerEvents="none" aria-hidden style={styles.foot} testID="foot-band">
      <Fade colour={colour} from="foot" {...FOOT} />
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

const styles = StyleSheet.create({
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, height: FOOT_HEIGHT },
});
