import { StyleSheet } from 'react-native';
import { radius, spacing, universe } from '@knowscroll/design-tokens';
import { printedSurface, useDisplay, useTalkTheme } from '@knowscroll/ui';

/** The paper of a card that stands among a room's messages: the same on either ground (D-145), so its words keep their ink. */
export function useChatPaper() {
  const { shadow } = useTalkTheme().card;
  const { breakpoint } = useDisplay();
  return {
    surface: printedSurface(),
    // As wide as a Reel or Scroll shared in Talk.
    style: [styles.paper, { width: breakpoint === 'desktop' ? 330 : 286, boxShadow: shadow }],
  };
}

const styles = StyleSheet.create({
  paper: {
    maxWidth: '100%',
    gap: spacing[2],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing['3.5'],
    borderRadius: radius.panel,
    backgroundColor: universe.paper,
  },
});
