import { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { coreRadius, type StageSize } from '../../empty-sky/empty-sky-layout';
import type { BirthHolder } from './birth-holder';
import { CoreBurst } from './core-burst';

/** A later star's core is this many times its sun, between these sizes in points: it opens into the sun it becomes. */
const CORE_PER_SUN = 2.4;
const CORE_SMALLEST = 16;
const CORE_LARGEST = 40;

/**
 * The core of a star held back for its birth, or opening: drawn over the canvas where the driver last placed it
 * (`BirthHolder.placeCore`), re-rendered only when that moves. The empty universe's first star opens from a core the
 * size of the empty sky's own, so the core the person was looking at is the one that breaks.
 */
export function BirthCoreLayer({ holder, size }: { readonly holder: BirthHolder; readonly size: StageSize }) {
  const core = useSyncExternalStore(holder.subscribe, holder.core, holder.core);
  if (core === null) return null;
  const radius = core.first
    ? coreRadius(size)
    : Math.min(CORE_LARGEST, Math.max(CORE_SMALLEST, core.sunPx * CORE_PER_SUN));
  // The burst's picture reaches about ten radii each way: held inside the stage, it never widens the page.
  return (
    <View pointerEvents="none" style={styles.clip}>
      <CoreBurst centre={{ x: core.x, y: core.y }} radius={radius} t={core.t} />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' },
});
