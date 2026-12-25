/** The heights of the chrome as measured on screen, and where the globe's caption and the stage's names fit between them. */
import { useMemo, useState } from 'react';
import { spacing } from '@knowscroll/design-tokens';
import type { Size, UniverseView } from '../universe-layout';
import { railBoxes, railClearance } from '../voyage/level-rail';
import { railOf } from '../voyage/rail-stops';
import { CAPTION_BELOW_GLOBE, captionBelowGlobe } from '../voyage/voyage-chains';

/**
 * Where the globe's name and hint start, as a share of the stage's height: just under the globe (`globePlacement`).
 * With less than this much room between there and the stack of chips below, the caption is set in its compact form (D-392).
 */
export const CAPTION_TOP_SHARE = 0.62;
const CAPTION_FULL_ROOM = 112;
/** The air kept between the caption and the chips under it. */
const CAPTION_GAP = 8;

/** What the chrome's parts report of themselves once they are drawn. */
export function useChromeHeights() {
  // Where the open card's top edge stands, from the bottom of the stage, once the card and the stack under it are drawn.
  const [bottomStackHeight, setBottomStackHeight] = useState(0);
  const [captionHeight, setCaptionHeight] = useState(0);
  /** Where the planet's title stands in its caption, once measured: the title keeps clear of the level rail's marks. */
  const [titleBox, setTitleBox] = useState<{ readonly y: number; readonly height: number } | null>(null);
  // Where the header's block ends, for the stage's names (`StageRoomContext`).
  const [topHeight, setTopHeight] = useState(0);
  const [cardTopInStack, setCardTopInStack] = useState<number | undefined>(undefined);
  return {
    bottomStackHeight,
    setBottomStackHeight,
    captionHeight,
    setCaptionHeight,
    titleBox,
    setTitleBox,
    topHeight,
    setTopHeight,
    cardTopInStack,
    setCardTopInStack,
  };
}

export type ChromeHeights = ReturnType<typeof useChromeHeights>;

/** Where the globe's caption stands, how much room its title has, and the room left over for the stage. */
export function useCaptionPlacement({
  heights: { bottomStackHeight, captionHeight, titleBox, topHeight },
  stageSize,
  voyage,
  wide,
  view,
  rail,
  sides,
  bottomInset,
}: {
  readonly heights: ChromeHeights;
  readonly stageSize: Size;
  readonly voyage: boolean;
  readonly wide: boolean;
  readonly view: UniverseView;
  /** Which stops the level rail has here. */
  readonly rail: Parameters<typeof railOf>[1];
  readonly sides: { readonly right: number };
  readonly bottomInset: number;
}) {
  // The name and hint stand under the globe, and never reach the chips below it: on a short screen they are set smaller, and
  // when even that does not leave room they stand on the chips (D-392).
  const captionRoom = stageSize.height * (1 - CAPTION_TOP_SHARE) - bottomStackHeight;
  const compactCaption = bottomStackHeight > 0 && captionRoom < CAPTION_FULL_ROOM;
  // The new look's globe is larger than the old one's: its caption stands under it (the prototype's rule), where the chips
  // leave room. On a short phone they do not: the caption then stands on the chips as ever and still meets the globe.
  const usualCaptionTop = Math.max(
    stageSize.height * CAPTION_TOP_SHARE,
    voyage && !wide ? captionBelowGlobe(stageSize) : 0,
  );
  const captionTop = Math.min(usualCaptionTop, stageSize.height - bottomStackHeight - CAPTION_GAP - captionHeight);
  // The level rail stands at the right edge, a third of the way down: on a short or narrow phone its current stop's name ("PLANET")
  // would meet the end of a long title. The title is measured, and made to stop short of whatever mark reaches its lines.
  const titleClear =
    voyage && titleBox !== null && captionHeight > 0
      ? railClearance(
          railBoxes(railOf('planet', rail), stageSize, wide, sides.right),
          { top: captionTop + titleBox.y, bottom: captionTop + titleBox.y + titleBox.height },
          stageSize.width - spacing[6] - sides.right,
        )
      : 0;
  // On a short phone the chips can leave the caption no room under a globe of the usual size: the caption then stands on
  // them, and the camera holds the globe small enough to stay clear of it (`globeRadiusPx`), easing as the chips change.
  const captionRaised =
    voyage &&
    !wide &&
    view.kind === 'planet' &&
    !view.landed &&
    captionHeight > 0 &&
    captionTop < usualCaptionTop - 0.5;
  const globeBottom = captionRaised ? captionTop - CAPTION_BELOW_GLOBE : null;
  const room = useMemo(
    () =>
      voyage
        ? {
            top: topHeight,
            bottom: stageSize.height - bottomStackHeight,
            floor: wide ? 0 : bottomInset,
            globeRoom: globeBottom === null ? null : { top: topHeight, bottom: globeBottom },
          }
        : null,
    [voyage, topHeight, stageSize.height, bottomStackHeight, wide, bottomInset, globeBottom],
  );
  return { compactCaption, usualCaptionTop, captionTop, titleClear, room };
}
