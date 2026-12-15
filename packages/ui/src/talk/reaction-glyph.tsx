import { useId } from 'react';
import { View } from 'react-native';
import Svg from 'react-native-svg';
import { reactionArt } from './reaction-art';
import type { ReactionKind } from './reaction-kinds';

/**
 * One of the five reactions, drawn: the app owns these glyphs and there is no emoji keyboard
 * (T3 kit). Always hidden from assistive technology: the control that holds it carries the name.
 */
export function ReactionGlyph({ kind, size = 20 }: { readonly kind: ReactionKind; readonly size?: number }) {
  const id = `reaction-${useId().replace(/[^\w-]/g, '')}`;
  const Art = reactionArt[kind];
  return (
    <View
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size} viewBox="0 0 48 48">
        <Art id={id} />
      </Svg>
    </View>
  );
}
