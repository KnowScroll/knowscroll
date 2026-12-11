import newKinds from '@knowscroll/scroll-model/fixtures/pictures/new-kinds-v3-ci.json';
import type { Picture, PictureKind, PictureState } from '@knowscroll/scroll-model';
import authored from './picture-samples-links-slots-exchange-amounts.json';
import type { PictureSample } from './picture-sample';

/**
 * The kinds added in #895 whose styled drawers have landed, so the pictures board shows them (a kind with no drawer is
 * drawn as a plain list, which the board's browser check counts as a fallback). Add a kind here when its drawer lands.
 */
export const DRAWN_NEW_KINDS: readonly PictureKind[] = [
  'curve',
  'scatter',
  'timeline',
  'links',
  'slots',
  'exchange',
  'amounts',
];

interface FixtureSample {
  readonly key: string;
  readonly kind: PictureKind;
  readonly scroll: string;
  readonly picture: unknown;
  readonly beats: readonly { readonly state: unknown }[];
}

/**
 * The states a Scroll's paragraphs put a picture in, in reading order: a paragraph that keeps the state of the one before
 * (a held beat, or two that show the same) adds nothing, so a plate is drawn once for each change.
 */
export function statesOfBeats(beats: readonly { readonly state: unknown }[]): readonly PictureState[] {
  const states: PictureState[] = [];
  let last = '';
  for (const beat of beats) {
    const json = JSON.stringify(beat.state);
    if (json === last) continue;
    last = json;
    states.push(beat.state as PictureState);
  }
  return states.length > 0 ? states : [{}];
}

/**
 * The picture kinds fixture (`new-kinds-v3-ci.json`: real pictures of published Scrolls, converted to the product shapes)
 * as board samples, one for each sample of a kind in `DRAWN_NEW_KINDS`, then the authored samples for the forms the real
 * ones lack (`picture-samples-links-slots-exchange-amounts.json`).
 */
export const newKindSamples: readonly PictureSample[] = [
  ...(newKinds.samples as unknown as readonly FixtureSample[])
    .filter((sample) => DRAWN_NEW_KINDS.includes(sample.kind))
    .map((sample): PictureSample => ({
      key: sample.key,
      origin: 'published',
      scroll: sample.scroll,
      picture: sample.picture as Picture,
      states: statesOfBeats(sample.beats),
    })),
  ...(authored as unknown as readonly PictureSample[]).filter((sample) =>
    DRAWN_NEW_KINDS.includes(sample.picture.kind),
  ),
];
