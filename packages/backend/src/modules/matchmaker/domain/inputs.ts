/**
 * What matching keeps of a person's own map: the library topics of their factual planets and the library systems of their factual
 * stars, and nothing else. Pure. The keys name library topics, never a place, a revision, a reading or a time.
 */

/** The part of an established Geography object this needs. */
export interface MapObject {
  readonly kind: 'system' | 'star' | 'planet' | 'region';
  readonly truthStatus: 'factual' | 'hypothetical';
  /** The object's library meaning: a topic for a planet, a system for a star. */
  readonly meaningId: string;
}

export interface MatchInputs {
  readonly planetKeys: readonly string[];
  readonly systemKeys: readonly string[];
}

/** The most keys of either kind one person keeps; a map holds at most 1000 places, so this is never reached by a real one. */
export const INPUT_KEYS_MAX = 200;

const keysOf = (objects: readonly MapObject[], kind: MapObject['kind']): readonly string[] =>
  [...new Set(objects.filter((o) => o.kind === kind && o.truthStatus === 'factual').map((o) => o.meaningId))]
    .sort()
    .slice(0, INPUT_KEYS_MAX);

/** A hypothetical place (a What-if the person made) is theirs to explore, not something they read, so it is not kept. */
export function inputsOf(objects: readonly MapObject[]): MatchInputs {
  return { planetKeys: keysOf(objects, 'planet'), systemKeys: keysOf(objects, 'star') };
}
