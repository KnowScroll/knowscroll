import { layout, spacing } from '@knowscroll/design-tokens';
import { useDisplay } from '@knowscroll/ui';

/**
 * How far a chat stays from the sides of its column: its messages, and the box under them. A desktop has more room.
 * `widest` is the messages' width with their sides, so wider sides don't make the words' own measure smaller.
 */
export function useChatSides() {
  const desktop = useDisplay().breakpoint === 'desktop';
  const messages = desktop ? 40 : layout.gutter;
  return {
    box: desktop ? spacing[8] : spacing[3],
    messages: {
      paddingHorizontal: messages,
      maxWidth: layout.measureDesktop + 2 * (messages - layout.gutter),
    },
  };
}
