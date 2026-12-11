import type { Picture, PictureState } from '@knowscroll/scroll-model';

/** One real (or, where it says so, authored) picture and the states the paragraphs of its Scroll put it in. */
export interface PictureSample {
  readonly key: string;
  /** `published`: taken from a published Scroll. `authored`: written for the style checks, never product content. */
  readonly origin: 'published' | 'authored';
  readonly scroll: string;
  readonly picture: Picture;
  readonly states: readonly PictureState[];
  /** The words of the Scroll's cover, for a sample whose cover is a case of the covers board (`covers=real`). */
  readonly cover?: { readonly kicker: string; readonly title: string; readonly dek: string; readonly minutes: number };
}
