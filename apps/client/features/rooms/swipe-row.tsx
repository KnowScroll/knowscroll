import type { ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { spacing } from '@knowscroll/design-tokens';
import { Icon, useDisplay, useTalkTheme } from '@knowscroll/ui';
import { useSwipeToReply } from '../conversations/use-swipe-reply';

/**
 * A message row that slides right to ask for a reply, as Talk's does (touch only, 60 px, a reply arrow behind it).
 * The slide, the tick and the reduced-motion rule are Talk's `useSwipeToReply`; this only gives a room's row the
 * same two layers. A row that cannot be replied to is drawn as it is, with no handlers.
 */
export function SwipeRow({
  enabled,
  onReply,
  testID,
  children,
}: {
  readonly enabled: boolean;
  readonly onReply: () => void;
  readonly testID: string;
  readonly children: ReactNode;
}) {
  const theme = useTalkTheme();
  const { reducedMotion } = useDisplay();
  const swipe = useSwipeToReply({ enabled, reducedMotion, onReply });
  return (
    <View testID={testID} {...swipe.handlers}>
      <Animated.View pointerEvents="none" style={[styles.arrow, { opacity: swipe.arrow }]}>
        <Icon name="reply" size={22} color={theme.textQuiet} />
      </Animated.View>
      <Animated.View style={swipe.slide}>{children}</Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  arrow: { position: 'absolute', left: spacing[2], top: '35%' },
});
