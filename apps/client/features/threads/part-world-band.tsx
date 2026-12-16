import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { paletteOf } from '../universe/planet/planet-palette';
import { PartWorldDisc, partWorldLook } from './part-world';

/** The top of a card about one Reel or Scroll: its painted world, in a glow of that world's own colours. Decoration. */
export function PartWorldBand({ assetId, height }: { readonly assetId: string; readonly height: number }) {
  const id = useId().replace(/[^\w-]/g, '');
  const { type, hueShift } = partWorldLook(assetId);
  const { sea } = paletteOf(type, hueShift);
  return (
    <View aria-hidden style={[styles.band, { height, backgroundColor: sea[3] }]} testID="world-band">
      <Svg width="100%" height="100%" style={styles.glow} preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={id} cx="30" cy="20" r="110" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={sea[0]} />
            <Stop offset="0.75" stopColor={sea[3]} />
          </RadialGradient>
        </Defs>
        <Rect width="100" height="100" fill={`url(#${id})`} />
      </Svg>
      <PartWorldDisc assetId={assetId} size={72} />
    </View>
  );
}

const styles = StyleSheet.create({
  band: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  glow: { position: 'absolute', top: 0, left: 0 },
});
