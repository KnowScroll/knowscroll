import { useMemo } from 'react';
import type { Scroll } from '@knowscroll/scroll-model';
import { Row } from './rows';
import { lateStage } from './stage/load-stage';
import { useLate } from './use-late';
import type { OpenStory } from './use-open-story';

/** All paragraphs of a Scroll, each in its room, with what the picture above it shows in words. */
export function StoryRows({
  scroll,
  opened: { laid, frame, motion, feet, pageScroll },
  pictureWordsShown,
}: {
  readonly scroll: Scroll;
  readonly opened: OpenStory;
  readonly pictureWordsShown: boolean;
}) {
  const stage = useLate(lateStage);
  const described = useMemo(() => stage?.describeStaging(scroll.staging), [stage, scroll.staging]);
  const { page, kinds, sizes, onHeight } = laid;
  return scroll.paragraphs.map((each, index) => {
    const placed = page.rows[index];
    const kind = kinds[index];
    const size = sizes[index];
    if (placed === undefined || kind === undefined || size === undefined) return null;
    return (
      <Row
        key={each.id}
        paragraph={each}
        index={index}
        kind={kind}
        placed={placed}
        isLast={index === scroll.paragraphs.length - 1}
        sizes={size}
        frame={frame}
        motion={motion}
        scrolled={pageScroll.scrolled}
        pictureWords={described?.[each.id]}
        pictureWordsShown={pictureWordsShown}
        foot={feet[index] ?? null}
        onHeight={onHeight}
      />
    );
  });
}
