import { useState } from 'react';
import { View } from 'react-native';
import type { ThreadStanding } from '@knowscroll/client-core';
import type { PublicPersonRef, ThreadEpisode, ThreadPlace } from '@knowscroll/contracts';
import { FadeIn, Glide, Travel, type Spot } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';
import { faceSpot, World } from './world';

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

/** One world of the cluster: which part, on which side, and where that is. */
interface Shown {
  readonly episode: ThreadEpisode;
  readonly name: 'before' | 'middle' | 'after';
  readonly spot: Spot;
}

/** The face of a friend on its way from one world to another. */
interface Hop {
  readonly person: PublicPersonRef;
  readonly from: Spot;
  readonly to: Spot;
}

const peopleOn = (episode: ThreadEpisode, places: readonly ThreadPlace[]): readonly PublicPersonRef[] =>
  places.filter(({ you, part }) => !you && part === episode.part).map(({ person }) => person);

/** Where each friend's face stands, for those whose face can be seen. */
function facesIn(
  worlds: readonly Shown[],
  places: readonly ThreadPlace[],
): ReadonlyMap<string, Hop['from'] & { of: string }> {
  const spots = worlds.flatMap(({ episode, spot }) => {
    const people = peopleOn(episode, places);
    return people.flatMap(({ personId }, index) => {
      const face = faceSpot(spot, index, people.length);
      return face === undefined ? [] : [[personId, { ...face, of: episode.assetId }] as const];
    });
  });
  return new Map(spots);
}

/** The friends who were seen on one world and are seen on another one now. */
function hopsBetween(
  worlds: readonly Shown[],
  before: readonly ThreadPlace[],
  after: readonly ThreadPlace[],
): readonly Hop[] {
  const was = facesIn(worlds, before);
  const is = facesIn(worlds, after);
  return after.flatMap(({ person }) => {
    const from = was.get(person.personId);
    const to = is.get(person.personId);
    return from === undefined || to === undefined || from.of === to.of ? [] : [{ person, from, to }];
  });
}

/**
 * Where you are in a thread, as a picture (D-509): your part large in the middle with a ring, the one before it on the left
 * and the one after it on the right, each with the faces of the friends who are there. A side without a part is empty. When
 * your part changes, each world goes to its new place; when a friend's does, their face hops to it. The thread card says all
 * of it in words, so a screen reader passes over this.
 */
export function WorldCluster({ standing, places, others, middle, paper = false }: WorldClusterProps) {
  const { before, here, after, done } = standing;
  const width = Math.round(middle * WIDTH);
  const side = Math.round(middle * SIDE.size);
  const top = Math.round(middle * SIDE.top);
  // In the order of the thread and not of size, so a part that changes sides stays the same world on the screen.
  const worlds: readonly Shown[] = [
    ...(before === undefined ? [] : [{ episode: before, name: 'before', spot: { x: 0, y: top, size: side } } as const]),
    { episode: here, name: 'middle', spot: { x: Math.round((width - middle) / 2), y: 0, size: middle } },
    ...(after === undefined
      ? []
      : [{ episode: after, name: 'after', spot: { x: width - side, y: top, size: side } } as const]),
  ];
  const [first] = useState(() => worlds.map(({ episode }) => episode.assetId));
  const [seen, setSeen] = useState({ places, here: here.assetId });
  const [hops, setHops] = useState<readonly Hop[]>([]);
  if (seen.places !== places || seen.here !== here.assetId) {
    setSeen({ places, here: here.assetId });
    // While the worlds themselves move, the faces go with them.
    const started = seen.here === here.assetId ? hopsBetween(worlds, seen.places, places) : [];
    const going = hops.filter(({ person }) => !started.some((hop) => hop.person.personId === person.personId));
    if (seen.here !== here.assetId) setHops([]);
    else if (started.length > 0) setHops([...going, ...started]);
  }
  const coming = hops.map(({ person }) => person.personId);
  return (
    <View aria-hidden style={{ width, height: Math.round(middle * HEIGHT) }} testID="world-cluster">
      {worlds.map(({ episode, name, spot }) => (
        <Glide key={episode.assetId} at={spot} style={{ zIndex: name === 'middle' ? 1 : 0 }} testID={`world-${name}`}>
          <FadeIn arrives={!first.includes(episode.assetId)}>
            <World
              episode={episode}
              size={spot.size}
              here={name === 'middle'}
              done={done(episode)}
              people={episode.part === undefined ? others : peopleOn(episode, places)}
              coming={coming}
              paper={paper}
            />
          </FadeIn>
        </Glide>
      ))}
      {hops.map((hop) => (
        <View key={hop.person.personId} style={{ zIndex: 2 }}>
          <Travel
            from={hop.from}
            to={hop.to}
            onArrive={() => setHops((all) => all.filter((each) => each !== hop))}
            testID={`hop-${hop.person.personId}`}
          >
            <PersonAvatar person={hop.person} size={hop.to.size} />
          </Travel>
        </View>
      ))}
    </View>
  );
}
