import { useEffect, useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type NativeSyntheticEvent, type TargetedEvent } from 'react-native';
import type { RoomStation } from '@knowscroll/contracts';
import { content, fontFamily, highlightRing, space, target, universe } from '@knowscroll/design-tokens';
import { Text, useFocusRing } from '@knowscroll/ui';
import type { UniverseIndex, Size, PlacedLabel } from './universe-layout';
import type { UniverseMapSession, UniverseViewState } from './universe-session';

/** What every scene (overview, system, planet) is drawn from. */
export interface SceneProps {
  readonly session: UniverseMapSession;
  readonly state: UniverseViewState;
  readonly index: UniverseIndex;
  readonly size: Size;
  /** A tap on a dust cue: the screen explains it; it is not a place and goes nowhere. */
  readonly onDust?: () => void;
  /** The room stations of this map, each beside a system it holds (U01, U02). Optional decoration around real places. */
  readonly stations?: readonly RoomStation[];
  /** A tap on a station opens its room (R01). */
  readonly onStation?: (roomId: string) => void;
}

/** A touched place's name is written this much larger ... */
const NAME_LIFT_SCALE = 1.14;
/** ... and brighter than the cream the others are written in. */
const LIT_NAME = '#FFFFFF';

/** The cream halo round a name on land (the prototype's `#FFFDF2`, stroked 4 wide): it reads on sea and land alike. */
const LAND_HALO = '#FFFDF2';
/** Width of a map label in 13 px semibold, estimated because text cannot be measured before it is drawn. */
export const labelWidth = (text: string, padding = 8) => Math.ceil(text.length * 7.3) + padding;
export const LABEL_HEIGHT = 20;
/**
 * A region's name on the ground is heavier and larger than anywhere else (the prototype writes it in Bricolage 800, 16 px
 * where the planet fills the view, with a cream halo): its box is taller and wider than a plain label's so no name is cut.
 */
export const GROUND_LABEL = { fontSize: 16, lineHeight: 20, height: 24, charWidth: 9 } as const;
/** Width of a ground name, estimated as {@link labelWidth} is, from the heavier 16 px type. */
export const groundLabelWidth = (text: string, padding = 12) =>
  Math.ceil(text.length * GROUND_LABEL.charWidth) + padding;
/** The "you are here" pill's dot and the gap after it: a pill that holds one is this much wider. */
export const HERE_DOT_ROOM = 12;

/** The kind word a screen reader hears after a place's name: "Machine learning, a system". */
export const KIND_PHRASE = { system: 'a system', star: 'a star', planet: 'a planet', region: 'a region' } as const;

/**
 * Whether the device has a pointer that hovers (a mouse). A touch screen's browser can still send a hover to whatever
 * stands under the last touch once the sky has moved on, and that must not light a place nobody is touching.
 */
const hovers = (): boolean =>
  typeof window === 'undefined' ||
  typeof window.matchMedia !== 'function' ||
  window.matchMedia('(hover: hover)').matches;

type LightSource = 'press' | 'hover' | 'focus';

/**
 * Whether a place is lit, from the three things that can light it, kept apart: a finger or mouse button down, a mouse over it,
 * the keyboard on it. It is lit while any is on, so a click that lets go leaves it lit under the pointer, and a pointer that
 * leaves leaves it lit under the keyboard. `onLight` is told only when the answer changes, and told `false` if the place goes
 * (a pinch or a stop that takes its button away never sends a press-out), so a light never sticks on a place that is gone.
 */
function useLight(onLight: ((on: boolean) => void) | undefined) {
  const sources = useRef<Record<LightSource, boolean>>({ press: false, hover: false, focus: false });
  const told = useRef(false);
  const latest = useRef(onLight);
  useEffect(() => {
    latest.current = onLight;
  });
  useEffect(
    () => () => {
      if (told.current) latest.current?.(false);
      told.current = false;
    },
    [],
  );
  return {
    set(source: LightSource, on: boolean) {
      const now = sources.current;
      now[source] = on;
      const lit = now.press || now.hover || now.focus;
      if (lit === told.current) return;
      told.current = lit;
      latest.current?.(lit);
    },
  };
}

/** Whether a focus event is the keyboard's (the web's `:focus-visible`: a press focuses a button too); anywhere else, every focus counts. */
function keyboardFocus(event: NativeSyntheticEvent<TargetedEvent>): boolean {
  const node = event.target as unknown as { matches?: (selector: string) => boolean } | null;
  return typeof node?.matches === 'function' ? node.matches(':focus-visible') : true;
}

/**
 * One tappable place: a 48 px target named with its name and kind. The drawing beneath is
 * decoration; this is the control (keyboard focus, screen reader, 48 px hit area).
 */
export function BodyTarget({
  x,
  y,
  size = target.comfortable,
  label,
  kind,
  hypothetical,
  selected,
  plain = false,
  floor = target.comfortable,
  tabbable = true,
  onPress,
  onLight,
  testID,
}: {
  readonly x: number;
  readonly y: number;
  readonly size?: number;
  /** The place's name; for something that is not a place, the whole accessible name. */
  readonly label: string;
  /** Omitted for dust, which is not a place and has no kind. */
  readonly kind?: keyof typeof KIND_PHRASE;
  readonly hypothetical?: boolean;
  readonly selected?: boolean;
  /** The selection is drawn by the scene (a pill), so no ring is drawn round the target. It is still announced as selected. */
  readonly plain?: boolean;
  /** The smallest side, when crowded bodies make the usual 48 px impossible (see `separateTargets`). */
  readonly floor?: number;
  /**
   * False for a button whose place is off the stage: it stays named for a screen reader but is no tab stop, so a Tab never
   * moves the browser's focus (and its scroll) to somewhere nobody can see (#995).
   */
  readonly tabbable?: boolean;
  readonly onPress: () => void;
  /**
   * Told when a finger comes down on the place, a mouse is over it, or the keyboard reaches it (`true`), and when that ends
   * (`false`): the new look lights the place and brings its name forward, so a person sees where they are about to go. A
   * finger that slides off before it lifts ends it too, and does not press.
   */
  readonly onLight?: (on: boolean) => void;
  readonly testID: string;
}) {
  const focus = useFocusRing('onDark');
  const light = useLight(onLight);
  const side = Math.max(size, floor);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={kind ? `${label}, ${KIND_PHRASE[kind]}${hypothetical ? ', hypothetical' : ''}` : label}
      accessibilityState={{ selected: Boolean(selected) }}
      aria-current={selected ? 'true' : undefined}
      {...(tabbable ? {} : { focusable: false, tabIndex: -1 })}
      onPress={onPress}
      {...focus.props}
      {...(onLight === undefined
        ? {}
        : {
            onPressIn: () => light.set('press', true),
            onPressOut: () => light.set('press', false),
            onHoverIn: () => hovers() && light.set('hover', true),
            onHoverOut: () => light.set('hover', false),
            // Only the keyboard's focus: a press focuses the button too, and must not light it again after it lets go.
            onFocus: (event: NativeSyntheticEvent<TargetedEvent>) => {
              focus.props.onFocus();
              if (keyboardFocus(event)) light.set('focus', true);
            },
            onBlur: () => {
              focus.props.onBlur();
              light.set('focus', false);
            },
          })}
      style={[
        styles.target,
        { left: x - side / 2, top: y - side / 2, width: side, height: side, borderRadius: side / 2 },
        focus.style,
        selected && !plain ? { borderWidth: highlightRing.width, borderColor: highlightRing.color } : null,
      ]}
    />
  );
}

/** A name drawn on the map: plain cream text on the sky, or a pill where the ground is busy (close-ups). */
export function MapLabel({
  label,
  text,
  variant = 'plain',
  calm,
  fade = 1,
  lit = false,
  strongHalo = false,
}: {
  readonly label: PlacedLabel;
  readonly text: string;
  /**
   * `land`: a name written on a planet's land in the new look, ink with a cream halo, as the prototype draws it. `ground`:
   * the same on the ground only, heavier and larger with a stronger halo (see {@link GROUND_LABEL}).
   */
  readonly variant?: 'plain' | 'pill' | 'selected' | 'here' | 'land' | 'ground';
  readonly calm?: boolean;
  /** How much of its light the name keeps, 0 to 1: the new look fades a name in with the size of what it names. */
  readonly fade?: number;
  /** A finger, a mouse or the keyboard is on the place: its name comes forward, whole, brighter and a little larger . */
  readonly lit?: boolean;
  /** A wider dark halo round a plain name, where the sky behind it is busy (a cluster's stars on a phone). */
  readonly strongHalo?: boolean;
}) {
  const pill = variant !== 'plain' && variant !== 'land' && variant !== 'ground';
  return (
    <View
      pointerEvents="none"
      style={[
        styles.label,
        { left: label.x, top: label.y, width: label.width, height: label.height },
        pill ? styles.pill : null,
        variant === 'selected' ? styles.selectedPill : null,
        variant === 'here' ? styles.herePill : null,
        fade < 1 ? { opacity: lit ? 1 : fade } : null,
        lit ? styles.litLabel : null,
      ]}
    >
      {variant === 'here' ? <View style={styles.hereDot} /> : null}
      {variant === 'ground' ? (
        // A second copy of the name under it, with its own halo, so the halo is stronger than one shadow can be.
        <View
          pointerEvents="none"
          style={styles.groundHaloLayer}
          aria-hidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text variant="spaceLabel" color={content.ink} align="center" numberOfLines={1} style={styles.groundHalo}>
            {text}
          </Text>
        </View>
      ) : null}
      <Text
        variant="spaceLabel"
        color={
          // A pill with a fixed fill takes the fixed ink: `content.ink` follows Appearance and goes cream in the dark one,
          // which on the "you are here" pill's cream paper is no text at all (#1016).
          variant === 'selected' || variant === 'here'
            ? universe.ink
            : variant === 'land' || variant === 'ground'
              ? content.ink
              : lit
                ? LIT_NAME
                : calm
                  ? space.label2
                  : space.label
        }
        align="center"
        numberOfLines={1}
        style={
          variant === 'ground'
            ? styles.groundText
            : variant === 'land'
              ? styles.landText
              : pill
                ? null
                : strongHalo
                  ? styles.strongHaloText
                  : styles.plainText
        }
      >
        {text}
      </Text>
    </View>
  );
}

/** Decoration and hit targets share one absolute layer over the drawing. */
export function SceneLayer({ children }: { readonly children: ReactNode }) {
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  target: { position: 'absolute', backgroundColor: 'transparent', cursor: 'pointer' as const },
  label: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  litLabel: { transform: [{ scale: NAME_LIFT_SCALE }] },
  pill: { backgroundColor: space.labelChip, borderRadius: 13, paddingHorizontal: 6 },
  selectedPill: { backgroundColor: space.focus },
  /** Where the ship stands, as the prototype marks it: a cream pill with the orange "you were here" dot. */
  herePill: { backgroundColor: universe.paper, flexDirection: 'row', gap: HERE_DOT_ROOM - 7 },
  hereDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: universe.orange },
  strongHaloText: { textShadowColor: space.s0, textShadowRadius: 9, textShadowOffset: { width: 0, height: 0 } },
  plainText: { textShadowColor: space.s0, textShadowRadius: 4, textShadowOffset: { width: 0, height: 0 } },
  landText: { textShadowColor: LAND_HALO, textShadowRadius: 4, textShadowOffset: { width: 0, height: 0 } },
  groundText: {
    fontFamily: fontFamily.display,
    fontWeight: '800',
    fontSize: GROUND_LABEL.fontSize,
    lineHeight: GROUND_LABEL.lineHeight,
    textShadowColor: LAND_HALO,
    textShadowRadius: 5,
    textShadowOffset: { width: 0, height: 0 },
  },
  groundHaloLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groundHalo: {
    fontFamily: fontFamily.display,
    fontWeight: '800',
    fontSize: GROUND_LABEL.fontSize,
    lineHeight: GROUND_LABEL.lineHeight,
    textShadowColor: LAND_HALO,
    textShadowRadius: 9,
    textShadowOffset: { width: 0, height: 0 },
  },
});
