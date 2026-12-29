import type { Fault } from '@knowscroll/scroll-model/admission';
import type { Staging } from '@knowscroll/scroll-model/stage';

/**
 * Somebody who is there as a whole. A hand on a handle is no person, a king's seal is none either, and cells crowd together and "they" part. A name
 * is somebody when it does what only people do.
 */
const PERSON =
  /\b(?:he|she|(?:wo|gentle)?m[ae]n|people|persons?|somebody|child(?:ren)?|boys?|girls?|farmers?|workers?|soldiers?|sailors?|captains?|officers?|passengers?|clerks?|bishops?|visitors?|keepers?|scientists?|doctors?|kings?|queens?)\b(?!['’]s?)/iu;
const NAMED = /\b\p{Lu}\p{Ll}+ (?:sits|walks|kneels|writes|reads|smiles|sleeps|speaks|looks (?:at|up|down))\b/u;
const showsPeople = (shows: string): boolean => PERSON.test(shows) || NAMED.test(shows);

/** Sketches that show people, for a maker who draws them badly: the figures of the library are better than any it can draw. */
export const sketchedPeople = ({ stages }: Staging): readonly Fault[] =>
  stages.flatMap((stage, index) => {
    if (stage.kind !== 'sketch') return [];
    const beat = stage.beats.findIndex(({ shows }) => showsPeople(shows));
    return beat < 0
      ? []
      : [
          {
            at: `stages.${String(index)}.beats.${String(beat)}.shows`,
            problem:
              'there is a person in this sketch, and people belong in scenes: show these pages as a scene with the things of the list, or sketch only the thing they work on',
          },
        ];
  });
