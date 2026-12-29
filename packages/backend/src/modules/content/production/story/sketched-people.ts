import type { Fault } from '@knowscroll/scroll-model/admission';
import type { Staging } from '@knowscroll/scroll-model/stage';

/** Somebody who is there as a whole. A hand on a handle is no person. */
const PERSON =
  /\b(?:he|she|they|men|women|people|persons?|figures?|crowd|child(?:ren)?|boys?|girls?|farmers?|workers?|soldiers?|sailors?|keepers?|scientists?|doctors?|kings?|queens?)\b|\b(?:wo)?man\b/iu;

/** Sketches that show people, for a maker who draws them badly: the figures of the library are better than any it can draw. */
export const sketchedPeople = ({ stages }: Staging): readonly Fault[] =>
  stages.flatMap((stage, index) => {
    if (stage.kind !== 'sketch') return [];
    const beat = stage.beats.findIndex(({ shows }) => PERSON.test(shows));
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
