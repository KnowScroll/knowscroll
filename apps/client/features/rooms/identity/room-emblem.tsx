import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  ROOM_SWATCHES,
  type ResidentColour,
  type ResidentRole,
  type RoomEmblemGlyph,
  type RoomKit,
} from '@knowscroll/contracts';
import { printed, universe } from '@knowscroll/design-tokens';
import { contrastOf } from './room-ground';
import { FRAME_OUTLINES, GLYPH_SHAPES, innerOutline, pathOf } from './shapes';

/**
 * A room's emblem (D-170): the frame in the kit's ink, its face in the ground and the glyph in the accent, drawn from the
 * closed vocabulary's own outlines. It is a picture and carries no meaning of its own: whatever shows it names the room
 * beside it, so it is hidden from screen readers.
 */
export function RoomEmblem({
  kit,
  size,
  testID,
}: {
  readonly kit: Pick<RoomKit, 'emblem' | 'palette'>;
  readonly size: number;
  readonly testID?: string;
}) {
  const { ground, accent, ink } = kit.palette;
  const outline = FRAME_OUTLINES[kit.emblem.frame];
  return (
    <View style={{ width: size, height: size }} aria-hidden accessibilityElementsHidden testID={testID}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d={pathOf([outline])} fill={ROOM_SWATCHES[ink]} />
        <Path d={pathOf([innerOutline(outline)])} fill={ROOM_SWATCHES[ground]} />
        {GLYPH_SHAPES[kit.emblem.glyph].map((shape, index) => (
          <Path
            // The shapes of a glyph are a fixed list, never reordered.
            key={index}
            d={pathOf(shape.contours)}
            fill={ROOM_SWATCHES[shape.role === 'mark' ? accent : ground]}
          />
        ))}
      </Svg>
    </View>
  );
}

/** A resident's colour: the word its cast row carries on the wire, as the swatch's value. The room's kit no longer decides it. */
export const residentColourOf = (colour: ResidentColour): string => ROOM_SWATCHES[colour];

/** Cream or ink, whichever reads on a resident's colour: the letter on its tile, the words on its chip in the @ picker. */
export const foregroundOnColour = (colour: string): string =>
  contrastOf(colour, printed.onAccent) >= contrastOf(colour, printed.ink) ? printed.onAccent : printed.ink;

/** `colour` with its light turned down to `share`. */
const darker = (colour: string, share: number): string =>
  `#${[1, 3, 5]
    .map((at) => Math.round(Number.parseInt(colour.slice(at, at + 2), 16) * share))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();

/**
 * The AI label among messages has the resident's colour (D-513): ink on a light one, cream on a dark one. Two lie between
 * (coral and sea), where neither reads at 4.5:1: those get as much darker as cream needs.
 */
export function labelColoursOf(colour: string): { readonly fill: string; readonly words: string } {
  if (contrastOf(colour, universe.ink) >= 4.5) return { fill: colour, words: universe.ink };
  let share = 1;
  while (contrastOf(darker(colour, share), universe.paper) < 4.5) share -= 0.02;
  return { fill: darker(colour, share), words: universe.paper };
}

/**
 * The glyph a resident wears: the room kit's mark for the Explainer and the Skeptic. The Storyteller and the Connector have no
 * mark in a kit (it names two), so each wears a fixed one: a book for the story, a spiral for what ties things together.
 */
export const FALLBACK_RESIDENT_GLYPHS = { storyteller: 'book', connector: 'spiral' } as const satisfies Record<
  'storyteller' | 'connector',
  RoomEmblemGlyph
>;
export const glyphOfResident = (kit: Pick<RoomKit, 'cast'>, role: ResidentRole): RoomEmblemGlyph =>
  role === 'explainer' || role === 'skeptic' ? kit.cast[role] : FALLBACK_RESIDENT_GLYPHS[role];

/**
 * The mark a resident wears in a room (D-170, R3 C): its glyph on a tile with square corners, which is how an AI is
 * drawn everywhere (never a face, never a person). The tile is the resident's own colour from its cast row; the glyph is
 * drawn in the room's ground, which every resident colour contrasts with. The AI label beside it carries the meaning.
 */
export function ResidentMark({
  kit,
  resident,
  size = 28,
  testID,
}: {
  readonly kit: Pick<RoomKit, 'palette' | 'cast'>;
  readonly resident: { readonly role: ResidentRole; readonly colour: ResidentColour };
  readonly size?: number;
  readonly testID?: string;
}) {
  const { ground } = kit.palette;
  const colour = residentColourOf(resident.colour);
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      testID={testID}
      style={[styles.tile, { width: size, height: size, backgroundColor: colour }]}
    >
      <Svg width={size} height={size} viewBox="0 0 24 24">
        {GLYPH_SHAPES[glyphOfResident(kit, resident.role)].map((shape, index) => (
          <Path key={index} d={pathOf(shape.contours)} fill={shape.role === 'mark' ? ROOM_SWATCHES[ground] : colour} />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  // An AI's corner is square (the room's messages draw it so too), softened a hair so the tile is not a hard box.
  tile: { borderRadius: 3, overflow: 'hidden' },
});
