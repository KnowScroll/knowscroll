import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@knowscroll/ui';
import { PressReach, raisedHitSlop } from '../press-area';
import type { Box, RailStop } from './rail-stops';

/** The rail's place: at the right edge, a third of the way down a phone, three tenths on a desktop (the prototype's). */
const RAIL_RIGHT = 8;
const RAIL_TOP_SHARE = { phone: 0.33, desktop: 0.3 } as const;
/** A stop's button: at least this wide and tall, so each dot is a target of its own (its press area is raised to 48, `press-area.tsx`). */
const STOP_TARGET = 44;
/** The prototype's colours: a cream dot for a stop, the yellow of "you are here", on a dark pill for its name. */
const DOT = 'rgba(255,253,242,0.45)';
const CURRENT_DOT = '#FFE44D';
const NAME = '#FFFDF2';
const NAME_PILL = 'rgba(2,3,8,0.55)';
/** About how wide a letter of the current stop's name is, and what its pill adds round it (padding, gap, dot). */
const NAME_LETTER = 7.2;
const PILL_EXTRA = 40;

const railTop = (height: number, desktop: boolean): number =>
  Math.round(height * (desktop ? RAIL_TOP_SHARE.desktop : RAIL_TOP_SHARE.phone));

/** A stop's mark is this tall, centred in its row; a dot's mark is this wide (the dot and its padding). */
const MARK_HEIGHT = 30;
const DOT_MARK = 15;

/**
 * What the rail draws on a stage of `size`, a box per stop, so the names of places keep out from under it: the dots
 * are narrow, and only the current stop's name is wide. Its buttons' wider touch targets are left out on purpose: a
 * name may sit beside a dot, and the "you are here" pill under the ship must not be dropped for a target.
 */
export function railBoxes(
  stops: readonly RailStop[],
  size: { readonly width: number; readonly height: number },
  desktop: boolean,
  inset = 0,
): Box[] {
  const top = railTop(size.height, desktop);
  return stops.map((stop, row) => {
    const width = stop.current ? stop.name.length * NAME_LETTER + PILL_EXTRA : DOT_MARK;
    return {
      x: size.width - RAIL_RIGHT - inset - width,
      y: top + row * STOP_TARGET + (STOP_TARGET - MARK_HEIGHT) / 2,
      width,
      height: MARK_HEIGHT,
    };
  });
}

/**
 * How far in from a column's right edge `edge` a block of text that spans `span` down the stage must stop to stay clear of
 * the rail's marks, `gap` away from the nearest (0 where no mark reaches it). The planet's title on a short or narrow phone
 * would otherwise run under the current stop's name ("PLANET"); it wraps instead.
 */
export function railClearance(
  marks: readonly Box[],
  span: { readonly top: number; readonly bottom: number },
  edge: number,
  gap = 12,
): number {
  let clear = 0;
  for (const mark of marks)
    if (mark.y < span.bottom && mark.y + mark.height > span.top) clear = Math.max(clear, edge - (mark.x - gap));
  return clear;
}

/**
 * The boxes the rail's buttons answer touches in: a row of {@link STOP_TARGET} per stop, as wide as the stop's mark (the
 * current one's pill) and at least that wide. No place's own tap target may sit under one (`placeTargets`), or a screen
 * reader's finger finds two buttons for one spot and an accessibility scan reports the overlap.
 */
export function railTargets(
  stops: readonly RailStop[],
  size: { readonly width: number; readonly height: number },
  desktop: boolean,
  inset = 0,
): Box[] {
  const top = railTop(size.height, desktop);
  return railBoxes(stops, size, desktop, inset).map((mark, row) => {
    const width = Math.max(STOP_TARGET, mark.width);
    return { x: size.width - RAIL_RIGHT - inset - width, y: top + row * STOP_TARGET, width, height: STOP_TARGET };
  });
}

/**
 * The level rail (`rail-stops.ts` says which stops): a dot per stop, the current one yellow with its name, each a button
 * "Go to …" that flies there. Read top to bottom it is the ladder from the farthest out to the ground, and a screen
 * reader hears it as one group that says so.
 */
export function LevelRail({
  stops,
  height,
  desktop,
  inset = 0,
  onGo,
}: {
  readonly stops: readonly RailStop[];
  /** The stage's height, for where the rail stands. */
  readonly height: number;
  readonly desktop: boolean;
  /** How far a notch or a camera cutout takes from the right edge (the safe-area inset): the rail stands inside it. */
  readonly inset?: number;
  readonly onGo: (stop: RailStop['stop']) => void;
}) {
  const top = railTop(height, desktop);
  return (
    <View
      pointerEvents="box-none"
      style={[styles.rail, { top, right: RAIL_RIGHT + inset }]}
      accessibilityRole="toolbar"
      accessibilityLabel="Where you are, from the ground out to other people’s universes"
      testID="voyage-rail"
    >
      {stops.map(({ stop, name, current }) => (
        <Pressable
          key={stop}
          accessibilityRole="button"
          accessibilityLabel={`Go to ${name}`}
          aria-current={current ? 'true' : undefined}
          onPress={() => onGo(stop)}
          hitSlop={raisedHitSlop(true)}
          style={styles.stop}
          testID={`voyage-rail-${stop}`}
        >
          <View style={[styles.mark, current ? styles.currentMark : null]}>
            {current ? (
              <Text variant="label" color={NAME} style={styles.name}>
                {name}
              </Text>
            ) : null}
            <View style={current ? styles.currentDot : styles.dot} />
          </View>
          <PressReach wide />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { position: 'absolute', right: RAIL_RIGHT, alignItems: 'flex-end' },
  stop: { minWidth: STOP_TARGET, height: STOP_TARGET, alignItems: 'flex-end', justifyContent: 'center' },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 8, height: MARK_HEIGHT, paddingHorizontal: 4 },
  currentMark: { paddingLeft: 10, paddingRight: 6, borderRadius: 999, backgroundColor: NAME_PILL },
  name: { fontSize: 10, lineHeight: 12, letterSpacing: 0.8, textTransform: 'uppercase' },
  dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: DOT },
  currentDot: { width: 11, height: 11, borderRadius: 5.5, backgroundColor: CURRENT_DOT },
});
