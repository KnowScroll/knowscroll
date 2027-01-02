import { useState } from 'react';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { space, spacing } from '@knowscroll/design-tokens';
import { Button, Text, useDisplay } from '@knowscroll/ui';
import { useAccountScopeIfPresent } from '../../providers/account-scope';
import { usesRail } from '../shell/app-navigation';
import { useShows } from '../access/shown';
import { ScreenFrame } from '../shell/screen-frame';
import { UniverseBackdrop } from '../universe/universe-backdrop';
import { FirstArrivalHint } from './first-arrival-hint';

/**
 * A03 "First arrival", what Explore shows a signed-out visitor: how to move around, with no survey. No Reel plays behind it,
 * so the hint stacks above the status instead of floating over it as drawn, and "Got it" dismisses it for this visit only.
 * With no title bar, the status line is the screen heading. While the server can't say who is signed in, nobody is asked to
 * sign in.
 */
export function FirstArrivalScreen() {
  const router = useRouter();
  const [hintVisible, setHintVisible] = useState(true);
  const { breakpoint } = useDisplay();
  const reels = useShows()('words:reel');
  const { state, manager } = useAccountScopeIfPresent();
  const unreached = state.status === 'unavailable';
  return (
    <ScreenFrame
      tone="space"
      pageTitle="Explore"
      backdrop={<UniverseBackdrop glow={false} />}
      bodyPlacement={usesRail(breakpoint) ? 'center' : 'end'}
    >
      <View style={styles.column}>
        {hintVisible && reels ? (
          <FirstArrivalHint
            lead="Once a Reel is playing:"
            lines={[
              { icon: 'arrowUp', text: 'Swipe up for something new' },
              { icon: 'arrowRight', text: 'Go deeper with the tab on the right' },
            ]}
            footnote="Prefer buttons? Every swipe also has a button and a key."
            onDismiss={() => setHintVisible(false)}
          />
        ) : null}
        <View role="status" style={styles.status}>
          <Text variant="displayL" color={space.label} heading={1}>
            Nothing is ready {reels ? 'to play ' : ''}yet.
          </Text>
          <Text variant="body" color={space.label2}>
            {unreached
              ? 'Can’t reach KnowScroll. This page tries again by itself.'
              : `Sign in to discover ${reels ? 'Reels and Scrolls' : 'Scrolls'}. There are no questions to answer first.`}
          </Text>
        </View>
        {unreached ? (
          <Button label="Try again" variant="space" onPress={() => void manager?.refresh()} />
        ) : (
          <Button
            label="Sign in"
            role="link"
            href="/welcome"
            variant="space"
            onPress={() => router.navigate('/welcome')}
          />
        )}
      </View>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  column: { gap: spacing[8], maxWidth: 560, width: '100%', alignSelf: 'center' },
  status: { gap: spacing[3] },
});
