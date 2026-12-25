import { Button, Text } from '@knowscroll/ui';
import { GlassSheet, SheetAction } from '../glass-sheet';

/** The sheet's words. A spark has no title and no count yet: it says what it is, and that opening it is how a universe begins. */
export const SPARK_KICKER = 'A spark';
export const SPARK_LINE = 'An invitation, not something you have. Opening it is how your universe begins.';

/**
 * What a tap on a spark opens: the kicker, one calm line, and the one button that goes to Explore, where a read begins.
 * It writes nothing and neither does the button: Explore does what it always does. A close button and the Escape key put
 * it away. On the web the sheet takes the keyboard when it opens.
 */
export function SparkSheet({ onOpen, onClose }: { readonly onOpen: () => void; readonly onClose: () => void }) {
  return (
    <GlassSheet
      testID="universe-spark-sheet"
      label={SPARK_KICKER}
      kicker={SPARK_KICKER}
      closeTestID="universe-spark-close"
      keyboard="takes"
      onClose={onClose}
    >
      <Text variant="body" color="#ffffff">
        {SPARK_LINE}
      </Text>
      <SheetAction>
        <Button label="Open" variant="space" onPress={onOpen} testID="universe-spark-open" />
      </SheetAction>
    </GlassSheet>
  );
}
