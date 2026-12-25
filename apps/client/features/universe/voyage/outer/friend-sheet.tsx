import { Button } from '@knowscroll/ui';
import { GlassSheet, SheetAction } from '../../glass-sheet';

/** What the card says above the friend's name. It says nothing of what the friend shares: the roster does not know. */
export const FRIEND_KICKER = 'Another universe';

/**
 * What a tap on a friend's bubble at the outer stop opens: the friend's name and the one
 * action, Visit, which is what the tap did before (the visit's own crossing film plays). Opening it writes nothing. A close
 * button and Escape put it away; Escape is heard here and goes no further, so it never also leaves the stop. On the web the
 * card takes the keyboard when it opens, and the screen gives it back to the bubble that opened it.
 */
export function FriendSheet({
  name,
  onVisit,
  onClose,
}: {
  readonly name: string;
  readonly onVisit: () => void;
  readonly onClose: () => void;
}) {
  return (
    <GlassSheet
      testID="outer-friend-sheet"
      label={`${FRIEND_KICKER}, ${name}`}
      kicker={FRIEND_KICKER}
      title={name}
      titleTestID="outer-friend-name"
      closeTestID="outer-friend-close"
      keyboard="takes"
      onClose={onClose}
    >
      <SheetAction>
        <Button label="Visit" variant="space" onPress={onVisit} testID="outer-friend-visit" />
      </SheetAction>
    </GlassSheet>
  );
}
