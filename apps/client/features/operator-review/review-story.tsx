import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { spacing } from '@knowscroll/design-tokens';
import { readingMinutesOf, type Scroll } from '@knowscroll/scroll-model';
import { printedSurface, StoryReader } from '@knowscroll/ui';
import { storyFoot } from '../scroll/story-foot';

const NO_INSETS = { top: 0, bottom: 0 };

/** A held `scroll-document.v4` as a reader will see it, with the decision at its end. The page around it has the controls. */
export function ReviewStory({
  document,
  stopFooter,
  end,
}: {
  readonly document: Scroll;
  readonly stopFooter: ((paragraphId: string) => ReactNode) | undefined;
  readonly end: ReactNode;
}) {
  return (
    <StoryReader
      scroll={document}
      foot={storyFoot(readingMinutesOf(document))}
      paused={false}
      commands={{}}
      top={null}
      actions={null}
      keepControls={false}
      stopFooter={stopFooter && ((id) => <View style={styles.paper}>{stopFooter(id)}</View>)}
      endSlot={<View style={styles.paper}>{end}</View>}
      insets={NO_INSETS}
    />
  );
}

const styles = StyleSheet.create({
  // The sources and the decision are printed on paper, and the page of a Scroll is dark.
  paper: { ...printedSurface, padding: spacing[4], marginVertical: spacing[4] },
});
