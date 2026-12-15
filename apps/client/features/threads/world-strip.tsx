import { StyleSheet, View } from 'react-native';
import type { ThreadSummary } from '@knowscroll/contracts';
import { universe } from '@knowscroll/design-tokens';
import { useTalkTheme } from '@knowscroll/ui';
import { PartWorldDisc } from './part-world';

/** How wide a world looks: alone, and in a group. */
const ONE = 40;
const WORLD = 28;
/** The painted ball fills this much of its picture (`PlanetDisc`), so the picture is drawn larger for the same ball. */
const BALL = 0.78;
/** Where each world stands, from the front one to the last. */
const PLACES = {
  2: [
    { left: 0, top: 4 },
    { left: 14, top: 14 },
  ],
  3: [
    { left: 0, top: 4 },
    { left: 11, top: 14 },
    { left: 22, top: 4 },
  ],
} as const;

/** A world nobody has painted here: a part the list knows only by its number, or a Scroll that is gone. */
function PlainWorld({ size, paper }: { readonly size: number; readonly paper: boolean }) {
  const { world } = useTalkTheme();
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2 },
        { backgroundColor: paper ? universe.paper2 : world },
      ]}
      testID="plain-world"
    />
  );
}

/**
 * What a thread is about, as small worlds (D-506): the one it began on in front, and a plain one behind it for each of
 * the next two parts of a series. The list knows how many parts there are, not which. Decoration only.
 */
export function WorldStrip({
  root,
  parts,
  paper = false,
}: {
  readonly root: ThreadSummary['root'];
  readonly parts: number;
  /** It stands on a paper card and not on Talk's ground. */
  readonly paper?: boolean;
}) {
  const first = (size: number) =>
    root.status === 'unavailable' ? (
      <PlainWorld size={size} paper={paper} />
    ) : (
      <View style={[styles.painted, { width: size, height: size }]}>
        <PartWorldDisc assetId={root.target.assetId} size={size / BALL} />
      </View>
    );
  if (parts < 2)
    return (
      <View aria-hidden style={[styles.strip, styles.one]}>
        {first(ONE)}
      </View>
    );
  return (
    <View aria-hidden style={styles.strip}>
      {PLACES[parts === 2 ? 2 : 3].map((place, index) => (
        <View key={place.left} style={[styles.world, place, { zIndex: 3 - index }]}>
          {index === 0 ? first(WORLD) : <PlainWorld size={WORLD} paper={paper} />}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { width: 52, height: 46 },
  one: { alignItems: 'center', justifyContent: 'center' },
  world: { position: 'absolute' },
  painted: { alignItems: 'center', justifyContent: 'center' },
});
