import { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { BodyTarget, LABEL_HEIGHT, labelWidth, MapLabel } from '../../scene-parts';
import type { UniverseOnScreen } from '../voyage-control';
import { onStage, standClearOf, type Box } from '../rail-stops';
import { HERE_GLOW_RADIUS } from './web-look';

/**
 * "You are here" at the web stop (the mock's `mark(po, RoPx, 'Your universe', ...)` and its warm glow): the name under the
 * glow the web layer draws at your stars' knot (`web-layer.ts`), and one real button over it that flies the camera in to
 * your first stars. The words are only a picture (hidden from assistive technology); the button names it all, once. It
 * follows where the controller says the knot is on screen, which moves with the camera, and fades with the web.
 */

/** What the layer reads of the camera's controller: where your stars' knot is on screen, told only when it visibly moved. */
export interface WebSource {
  readonly web: () => UniverseOnScreen | null;
  readonly subscribe: (listener: () => void) => () => void;
}

/** The words drawn under the glow, and the whole name of the button. */
export const HERE_WORDS = 'You are here';
export const HERE_BUTTON_NAME = 'You are here: your first stars';
/** The button is live once the web is this much in, so a flight half made or a pinch never starts one. */
const BUTTON_FROM = 0.6;
/** A point to a button's side, in layout points: the least a target is. */
const TARGET = 48;
/** The words stand this many points beyond the glow's own edge, centred on the knot. */
const WORDS_GAP = 6;

/** Out of reach of assistive technology: the button names the glow, and the words only repeat it. */
const HIDDEN = {
  'aria-hidden': true,
  importantForAccessibility: 'no-hide-descendants',
  accessibilityElementsHidden: true,
} as const;

export function WebHere({
  source,
  atStop,
  viewport,
  keepOff,
  reducedMotion,
  onHere,
}: {
  readonly source: WebSource;
  /** The camera is at the web stop (or going there), not only passing through the web's fade. */
  readonly atStop: boolean;
  readonly viewport: { readonly width: number; readonly height: number };
  /** The rail's touch boxes: the button keeps off them, as a place's target does. */
  readonly keepOff: readonly Box[];
  readonly reducedMotion: boolean;
  /** The button: fly in to your first stars. */
  readonly onHere: () => void;
}) {
  const sighting = useSyncExternalStore(source.subscribe, source.web, source.web);
  if (sighting === null) return null;
  const share = sighting.web ?? 0;
  // The words and the button are the web stop's: past it, as the friends' field comes in (`fade`), they are gone, and
  // your universe is a bubble among the others, named "Your universe" by the outer layer.
  const fade = reducedMotion ? (share > 0 && sighting.fade < 1 ? 1 : 0) : share * (1 - sighting.fade);
  if (fade <= 0.001) return null;
  const words = { id: 'web-here', width: labelWidth(HERE_WORDS), height: LABEL_HEIGHT };
  const below = HERE_GLOW_RADIUS * sighting.radiusPx + WORDS_GAP;
  const at = standClearOf({ x: sighting.x, y: sighting.y }, TARGET, keepOff, viewport);
  return (
    <View testID="web-here-layer" pointerEvents="box-none" style={[StyleSheet.absoluteFill, { opacity: fade }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} {...HIDDEN} testID="web-here-words">
        <MapLabel label={{ ...words, x: sighting.x - words.width / 2, y: sighting.y + below }} text={HERE_WORDS} />
      </View>
      {atStop && share >= BUTTON_FROM && sighting.fade === 0 ? (
        <BodyTarget
          testID="web-here"
          x={at.x}
          y={at.y}
          size={TARGET}
          label={HERE_BUTTON_NAME}
          plain
          tabbable={onStage({ x: at.x, y: at.y, size: TARGET }, viewport)}
          onPress={onHere}
        />
      ) : null}
    </View>
  );
}
