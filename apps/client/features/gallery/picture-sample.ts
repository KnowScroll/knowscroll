import type { Picture, PictureState } from '@knowscroll/scroll-model';

/** One real (or, where it says so, authored) picture and the states the paragraphs of its Scroll put it in. */
export interface PictureSample {
  readonly key: string;
  /** `published`: taken from a published Scroll. `authored`: written for the style checks, never product content. */
  readonly origin: 'published' | 'authored';
  readonly scroll: string;
  readonly picture: Picture;
  readonly states: readonly PictureState[];
}
