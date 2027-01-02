import type { ThingName } from '../stage/catalogue/index.js';
import { knownIn, list, nameThing, NOTHING_KNOWN, partIn } from '../stage/describe.js';
import type { Staging } from '../stage/language.js';
import { PLACES } from '../stage/places.js';
import { visibleIn } from '../stage/visible.js';

const PEOPLE: readonly ThingName[] = ['person', 'crowd', 'portrait', 'board'];

/**
 * What stands in each picture of a scene, and where. Two pictures with the same cast are the same picture to a reader, also when a person sat
 * in the one and stands in the other. A picture that is meant to stay as it is has none.
 */
export function castOfPictures(staging: Staging): Readonly<Record<string, string>> {
  return Object.fromEntries(
    staging.stages.flatMap((stage) => {
      if (stage.kind !== 'scene') return [];
      const known = knownIn(stage);
      const visible = visibleIn(stage);
      return stage.beats.flatMap((beat, index): [string, string][] => {
        if (beat.shot === 'hold' || beat.shot === 'quote' || beat.shot === 'share') return [];
        const { states, counts } = known[index] ?? NOTHING_KNOWN;
        const names = [...(visible[index] ?? [])].map((id) => {
          const thing = stage.things[id];
          const isPerson = thing !== undefined && 'is' in thing && PEOPLE.includes(thing.is);
          return nameThing(id, thing, staging, { counts, states: isPerson ? NOTHING_KNOWN.states : states });
        });
        const said = beat.number === undefined ? '' : `, with ${beat.number}`;
        return [
          [
            beat.p,
            `${partIn(stage, beat, { states, counts })}${list(names.toSorted())} ${PLACES[stage.place].words}${said}`,
          ],
        ];
      });
    }),
  );
}
