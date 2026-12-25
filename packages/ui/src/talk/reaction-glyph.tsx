import { useId } from 'react';
import { View } from 'react-native';
import Svg from 'react-native-svg';
import { Emoji } from '../emoji/emoji';
import { useEmoji } from '../emoji/emoji-setting';
import { reactionArt } from './reaction-art';
import { isDrawnReaction, type ReactionKind } from './reaction-kinds';

/**
 * A reaction, drawn: one of the five, which the app owns (T3 kit), or any other emoji, moving as it does in a message
 * (D-516). Always hidden from assistive technology: the control that holds it carries the name.
 */
export function ReactionGlyph({ kind, size = 20 }: { readonly kind: ReactionKind; readonly size?: number }) {
  const id = `reaction-${useId().replace(/[^\w-]/g, '')}`;
  const { cut } = useEmoji();
  const Art = isDrawnReaction(kind) ? reactionArt[kind] : undefined;
  const look = cut(kind).find((piece) => typeof piece === 'object') ?? { text: kind };
  return (
    <View
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ width: size, height: size }}
    >
      {Art === undefined ? (
        <Emoji look={look} size={size} />
      ) : (
        <Svg width={size} height={size} viewBox="0 0 48 48">
          <Art id={id} />
        </Svg>
      )}
    </View>
  );
}
