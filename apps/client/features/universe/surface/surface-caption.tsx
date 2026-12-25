/** The planet's name and hint under its globe. */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { space, spacing } from '@knowscroll/design-tokens';
import { Tag, Text } from '@knowscroll/ui';
import type { UniverseIndex, UniverseView } from '../universe-layout';
import type { SafeInsets } from '../voyage/stage-room';
import { CAPTION_TOP_SHARE, type ChromeHeights, type useCaptionPlacement } from './use-chrome-layout';

/** The colour of the globe's hint, from the design. */
const HINT_COLOUR = '#B8E2E3';
/** The new look's hint under a globe: the prototype's, with no mark beside it. */
const VOYAGE_HINT_COLOUR = '#9CE8F0';

/** Makes the caption of a view: the one in view, and during a step down the one being left. */
export function captionsOf({
  index,
  visitor,
  voyage,
  wide,
  simple,
  sides,
  galaxies,
  heights: { captionHeight, setCaptionHeight, setTitleBox },
  placement: { compactCaption, usualCaptionTop, captionTop, titleClear },
}: {
  readonly index: UniverseIndex;
  /** Given on a friend's universe. */
  readonly visitor: object | undefined;
  readonly voyage: boolean;
  readonly wide: boolean;
  readonly simple: boolean;
  readonly sides: SafeInsets;
  /** The systems of your own universe that are galaxies. */
  readonly galaxies: { has: (systemId: string) => boolean } | null;
  readonly heights: ChromeHeights;
  readonly placement: ReturnType<typeof useCaptionPlacement>;
}): (shown: UniverseView) => ReactNode {
  // A topic of a galaxy is one of its stars, with no globe to name and no ground to land on: the header says where you are.
  const inGalaxyStar = (shown: UniverseView): boolean =>
    shown.kind === 'planet' && galaxies !== null && galaxies.has(shown.planet.parentId);
  return (shown: UniverseView): ReactNode =>
    shown.kind === 'planet' && !shown.landed && !simple && !inGalaxyStar(shown) ? (
      <View
        style={[
          styles.caption,
          { left: spacing[6] + sides.left, right: spacing[6] + sides.right },
          compactCaption ? styles.captionCompact : null,
          captionHeight > 0 ? { top: captionTop } : voyage && !wide ? { top: usualCaptionTop } : null,
        ]}
        pointerEvents="none"
        onLayout={(event) => setCaptionHeight(event.nativeEvent.layout.height)}
      >
        <Text variant="label" color={space.label2}>
          {`A planet in ${index.byId.get(shown.planet.parentId)?.label ?? 'your universe'}`}
        </Text>
        <View
          style={titleClear > 0 ? { marginRight: titleClear } : null}
          onLayout={(event) => {
            const { y, height } = event.nativeEvent.layout;
            setTitleBox((was) => (was !== null && was.y === y && was.height === height ? was : { y, height }));
          }}
        >
          <Text
            variant="displayL"
            heading={1}
            color={space.label}
            style={compactCaption ? styles.captionTitleCompact : styles.captionTitle}
          >
            {shown.planet.label}
          </Text>
        </View>
        {shown.planet.truthStatus === 'hypothetical' ? <Tag label="Hypothetical" variant="hypothetical" /> : null}
        <View style={compactCaption ? styles.globeHintCompact : styles.globeHint}>
          {voyage ? null : (
            <View style={compactCaption ? styles.hintMarkCompact : styles.hintMark} aria-hidden>
              <Text variant="meta" color={HINT_COLOUR}>
                ↔
              </Text>
            </View>
          )}
          <Text variant="uiS" color={voyage ? VOYAGE_HINT_COLOUR : HINT_COLOUR}>
            {visitor ? 'Drag to rotate' : 'Drag to rotate · tap to land'}
          </Text>
        </View>
      </View>
    ) : null;
}

const styles = StyleSheet.create({
  caption: {
    position: 'absolute',
    left: spacing[6],
    right: spacing[6],
    top: `${CAPTION_TOP_SHARE * 100}%`,
    gap: spacing['1.5'],
  },
  captionTitle: { fontSize: 30, lineHeight: 34 },
  captionCompact: { gap: 2 },
  captionTitleCompact: { fontSize: 26, lineHeight: 28 },
  globeHint: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginTop: spacing[1] },
  globeHintCompact: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  hintMark: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintMarkCompact: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
