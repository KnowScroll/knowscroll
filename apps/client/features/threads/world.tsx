import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { PublicPersonRef, ThreadEpisode } from '@knowscroll/contracts';
import { universe, youColour } from '@knowscroll/design-tokens';
import { FadeIn, Icon, PopIn, Text, useTalkTheme, type Spot } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';
import { hasPartWorld, PaintedWorld } from './part-world';

/** A face is this much of the world it sits on, and never smaller than `LEAST_FACE`. */
const FACE = 0.425;
const LEAST_FACE = 12;
/** More faces than this on one world are a count. */
const FACES = 2;
/** The last face stands this far outside its world, and each lies this much over the one before it. */
const FACE_OUT = { right: 5, bottom: 4 };
const FACE_OVER = 5;
const CHECK = 15;
/** Where the round edge of a world is on the line to its corner, as a part of the world's size. */
const EDGE = (1 - Math.SQRT1_2) / 2;
/** The check stands on that edge, a little outside it. */
const checkAt = (size: number): number => Math.max(-4, Math.round(size * EDGE) - 10);
/** The ring around the part that is yours: how far out it stands, and how wide it is. */
const RING = { out: 4, wide: 2.5 };
/** Yellow alone does not show on paper or on a light sky. */
const RING_EDGE = '0px 0px 0px 1.5px rgba(21,48,42,0.5)';

/** How wide a face is on a world of this size. */
const faceOn = (size: number): number => Math.max(LEAST_FACE, Math.round(size * FACE));

/** Where one of `count` faces stands on a world that stands at `world`, for a face on its way. Nothing for one that is only counted. */
export function faceSpot(world: Spot, index: number, count: number): Spot | undefined {
  if (index >= FACES || count > FACES) return undefined;
  const size = faceOn(world.size);
  const behind = (count - 1 - index) * (size - FACE_OVER);
  return {
    x: world.x + world.size + FACE_OUT.right - size - behind,
    y: world.y + world.size + FACE_OUT.bottom - size,
    size,
  };
}

export interface WorldProps {
  readonly episode: ThreadEpisode;
  /** How wide the world is. Its ring, check and faces stand a little outside it. */
  readonly size: number;
  /** It is the person's own part now. */
  readonly here?: boolean;
  /** They opened it and are past it. */
  readonly done?: boolean;
  /** The others who are on it, or finished it last. */
  readonly people?: readonly PublicPersonRef[];
  /** Those of them who are still on their way here: their place is kept free. */
  readonly coming?: readonly string[];
  /** It stands on a paper card and not on Talk's ground. */
  readonly paper?: boolean;
}

/**
 * A part of a thread as its painted world (D-509), with who is there. A picture only: whatever shows it says the same in
 * words. A part that is gone has no art, so it keeps its number on a plain world.
 */
export function World({
  episode,
  size,
  here = false,
  done = false,
  people = [],
  coming = [],
  paper = false,
}: WorldProps) {
  const theme = useTalkTheme();
  const daylight = theme.name === 'daylight';
  const ground = paper ? universe.paper : theme.ground[daylight ? 2 : 0];
  const face = faceOn(size);
  // What was there from the start is simply there; what comes later comes into sight.
  const [first] = useState({ here, done });
  const shown = people.slice(0, FACES);
  const more = people.length - shown.length;
  const edge = { boxShadow: `0px 0px 0px 2px ${ground}` };
  return (
    <View aria-hidden style={{ width: size, height: size }} testID={`world-${episode.assetId}`}>
      {hasPartWorld(episode) ? (
        <PaintedWorld assetId={episode.assetId} size={size} />
      ) : (
        <View
          style={[styles.gone, { borderRadius: size / 2, backgroundColor: paper ? universe.paper2 : theme.world }]}
          testID="world-gone"
        >
          {episode.part === undefined ? null : (
            <Text variant="monoXs" color={paper ? universe.ink2 : theme.textQuiet}>
              {String(episode.part)}
            </Text>
          )}
        </View>
      )}
      {here ? (
        <FadeIn
          arrives={!first.here}
          style={[styles.ring, { borderRadius: size }, paper || daylight ? { boxShadow: RING_EDGE } : null]}
          testID="world-here"
        />
      ) : null}
      {done ? (
        <PopIn
          arrives={!first.done}
          style={[styles.done, { top: checkAt(size), left: checkAt(size) }]}
          testID="world-done"
        >
          <Icon name="check" size={10} strokeWidth={3.4} color={universe.ink} />
        </PopIn>
      ) : null}
      {shown.length === 0 ? null : (
        <View style={styles.faces}>
          {shown.map((person, index) =>
            coming.includes(person.personId) ? (
              <View key={person.personId} style={[{ width: face }, index === 0 ? null : styles.next]} />
            ) : (
              <View
                key={person.personId}
                style={[edge, { borderRadius: face / 2 }, index === 0 ? null : styles.next]}
                testID={`face-${person.personId}`}
              >
                <PersonAvatar person={person} size={face} />
              </View>
            ),
          )}
          {more === 0 ? null : (
            <View
              style={[styles.more, styles.next, edge, { minWidth: face, height: face, borderRadius: face / 2 }]}
              testID="more-faces"
            >
              <Text variant="monoXs" color={universe.ink} style={{ fontSize: face * 0.42, lineHeight: face * 0.5 }}>
                {`+${String(more)}`}
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const RING_AT = -(RING.out + RING.wide);

const styles = StyleSheet.create({
  gone: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ring: {
    position: 'absolute',
    top: RING_AT,
    right: RING_AT,
    bottom: RING_AT,
    left: RING_AT,
    borderWidth: RING.wide,
    borderColor: youColour.face,
  },
  done: {
    position: 'absolute',
    width: CHECK,
    height: CHECK,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: CHECK / 2,
    backgroundColor: '#FFFFFF',
    boxShadow: `0px 0px 0px 1.5px ${universe.ink}`,
  },
  faces: { position: 'absolute', right: -FACE_OUT.right, bottom: -FACE_OUT.bottom, flexDirection: 'row' },
  next: { marginLeft: -FACE_OVER },
  more: { alignItems: 'center', justifyContent: 'center', backgroundColor: universe.paper },
});
