import { StyleSheet } from 'react-native';
import { radius, spacing, universe } from '@knowscroll/design-tokens';
import { printedSurface, useTalkTheme } from '@knowscroll/ui';

/** The paper of a card that stands among a room's messages: the same on either ground (D-145), so its words keep their ink. */
export function useChatPaper() {
  const { shadow } = useTalkTheme().card;
  return { surface: printedSurface(), style: [styles.paper, { boxShadow: shadow }] };
}

const styles = StyleSheet.create({
  paper: {
    width: 286,
    maxWidth: '100%',
    gap: spacing[2],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing['3.5'],
    borderRadius: radius.panel,
    backgroundColor: universe.paper,
  },
});
