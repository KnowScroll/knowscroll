import {
  lightItem,
  pickItems,
  scrubPositions,
  type Control,
  type Picture,
  type PictureState,
  type ScrollDocumentV3,
} from '@knowscroll/scroll-model';
import type { WriteSample, WriteStep } from '../../domain/live-picture/request.js';

/**
 * From a stored document v3 to what the live code generator is asked (#895, D-480): which picture of a Scroll is worth a live program, and the
 * request for it (the beats that show it, the states they set, their linked phrases, the picture's data). Pure.
 */

/** The kinds a live program may draw: the mechanism kinds of the owner's decision (issue #895, Q35 A). */
export const LIVE_PICTURE_KINDS = ['flow', 'cycle', 'grid'] as const;

/** A picture of a served Scroll that may get a live program. */
export interface CandidatePicture {
  readonly pictureId: string;
  readonly title: string;
  readonly kind: string;
  /** How many beats show it. */
  readonly beats: number;
}

const isLiveKind = (kind: string): boolean => (LIVE_PICTURE_KINDS as readonly string[]).includes(kind);

/**
 * The picture of a document a live program is made for: the one the most beats show, of kind flow, cycle or grid, the first declared on a tie.
 * `undefined` when the Scroll is not a mechanism (its `shape`) or has no picture of those kinds that a beat shows.
 */
export function candidatePictureOf(document: ScrollDocumentV3): CandidatePicture | undefined {
  if (document.shape !== 'mechanism') return undefined;
  const counts = new Map<string, number>();
  for (const section of document.sections)
    for (const beat of section.beats)
      if (beat.show !== undefined) counts.set(beat.show.picture, (counts.get(beat.show.picture) ?? 0) + 1);
  let best: CandidatePicture | undefined;
  for (const picture of document.pictures) {
    const beats = counts.get(picture.id) ?? 0;
    if (beats === 0 || !isLiveKind(picture.kind)) continue;
    if (best === undefined || beats > best.beats)
      best = { pictureId: picture.id, title: picture.title, kind: picture.kind, beats };
  }
  return best;
}

/**
 * The states a control can put its picture in, in the order the control offers them. The reader's own function is `controlStatesOf` in
 * `packages/ui/src/scroll/folio/from-v3.ts`, built from the same scroll-model rules; the two stay in step because both only call them.
 */
function controlStatesOf(control: Control, picture: Picture, state: PictureState): readonly PictureState[] {
  switch (control.kind) {
    case 'scrub':
      return scrubPositions(picture, state, control.along).map((position) => position.state);
    case 'switch':
      return [control.to];
    case 'pick':
      return pickItems(picture).map((item) => lightItem(picture, state, item.id));
  }
}

/**
 * The steps one picture goes through, in reading order: each beat that shows it, then after a beat with a control the states the control can
 * reach, so every state a reader can see has the index the frame is sent (`statesOfPictures` in the reader). Pure.
 */
export function stepsOfPicture(document: ScrollDocumentV3, picture: Picture): readonly WriteStep[] {
  const steps: WriteStep[] = [];
  for (const section of document.sections)
    for (const beat of section.beats) {
      if (beat.show === undefined || beat.show.picture !== picture.id) continue;
      steps.push({
        paragraph: beat.text,
        state: beat.show.state,
        links: beat.links.map((link) => ({ phrase: link.phrase, part: link.part })),
      });
      if (beat.kind === 'plain' && beat.control !== undefined)
        for (const state of controlStatesOf(beat.control, picture, beat.show.state))
          steps.push({ paragraph: undefined, state, links: [] });
    }
  return steps;
}

/** The request for one picture of a document; `undefined` when the document has no such picture or no beat shows it. */
export function sampleOfPicture(document: ScrollDocumentV3, pictureId: string): WriteSample | undefined {
  const picture = document.pictures.find((candidate) => candidate.id === pictureId);
  if (picture === undefined) return undefined;
  const steps = stepsOfPicture(document, picture);
  if (steps.length === 0) return undefined;
  return { scroll: document.title, picture: picture as unknown as Readonly<Record<string, unknown>>, steps };
}
