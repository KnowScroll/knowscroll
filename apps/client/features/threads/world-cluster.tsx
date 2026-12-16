import { StyleSheet, View } from 'react-native';
import type { ThreadStanding } from '@knowscroll/client-core';
import type { PublicPersonRef, ThreadEpisode, ThreadPlace } from '@knowscroll/contracts';
import { World } from './world';

/** How large the worlds are and where they stand, for a middle one of 1. */
const WIDTH = 2.22;
const HEIGHT = 1.11;
const SIDE = { size: 0.52, top: 0.37 };

export interface WorldClusterProps {
  readonly standing: ThreadStanding;
  /** Where the people of the thread are, as each of them shares it. */
  readonly places: readonly ThreadPlace[];
  /** The others in the thread. In a thread about one thing nobody has a place, so they are simply on its world. */
  readonly others: readonly PublicPersonRef[];
  /** How wide the world in the middle is. */
  readonly middle: number;
  readonly paper?: boolean;
}

/**
 * Where you are in a thread, as a picture (D-509): your part large in the middle with a ring, the one before it on the left
 * and the one after it on the right, each with the faces of the friends who are there. A side without a part is empty. The
 * thread card says all of it in words, so a screen reader passes over this.
 */
export function WorldCluster({ standing, places, others, middle, paper = false }: WorldClusterProps) {
  const { before, here, after, done } = standing;
  const on = (episode: ThreadEpisode): readonly PublicPersonRef[] =>
    episode.part === undefined
      ? others
      : places.filter((place) => !place.you && place.part === episode.part).map((place) => place.person);
  const side = Math.round(middle * SIDE.size);
  const world = (episode: ThreadEpisode, size: number) => (
    <World
      episode={episode}
      size={size}
      here={episode === here}
      done={done(episode)}
      people={on(episode)}
      paper={paper}
    />
  );
  return (
    <View
      aria-hidden
      style={{ width: Math.round(middle * WIDTH), height: Math.round(middle * HEIGHT) }}
      testID="world-cluster"
    >
      {before === undefined ? null : (
        <View style={[styles.side, { left: 0, top: Math.round(middle * SIDE.top) }]} testID="world-before">
          {world(before, side)}
        </View>
      )}
      {after === undefined ? null : (
        <View style={[styles.side, { right: 0, top: Math.round(middle * SIDE.top) }]} testID="world-after">
          {world(after, side)}
        </View>
      )}
      <View style={styles.middle} testID="world-middle">
        {world(here, middle)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  side: { position: 'absolute' },
  middle: { alignSelf: 'center' },
});
