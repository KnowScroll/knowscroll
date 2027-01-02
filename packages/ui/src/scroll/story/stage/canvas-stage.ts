import { fontFamily, story } from '@knowscroll/design-tokens';
import { pictureAt, prepareStaging, STAGE_WIDTH, type Staging } from '@knowscroll/scroll-model/stage';
import { canDrawPicture, CanvasPen, drawPicture, isPaleAtTop, SpriteCache, type Sheet } from '@knowscroll/scroll-stage';
import type { MoreArt } from '@knowscroll/scroll-stage/more-things';
import type { StoryFrame } from '../frame';
import type { PictureView } from './view';

/**
 * Draws the picture of a Scroll on a canvas. It is loaded when the first Scroll or cover is shown, never before: this file brings all
 * the drawings with it but those of the objects and machines.
 */
export interface CanvasStage {
  readonly resize: (frame: StoryFrame, titleEnds: number | null) => void;
  /** False when the picture shows a thing whose drawing is not here yet. Then nothing is touched: what was last drawn stays. */
  readonly draw: (view: PictureView) => boolean;
  /** Draws what a later position needs, out of sight, so that no picture is late when the reader gets there. */
  readonly prepare: (position: number) => void;
}

const fonts = { display: fontFamily.display, text: fontFamily.text };

function sheet(width: number, height: number): Sheet {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  const context = image.getContext('2d');
  if (context === null) throw new Error('this browser has no canvas');
  return { context, image };
}

/**
 * The drawings are kept while the reader goes from a cover into its Scroll and back, so that nothing is drawn twice. Only a drawing the
 * writer made has a name of its own story, so stories with such drawings do not share.
 */
const KEPT = 2;
const caches = new Map<string, SpriteCache>();

function cacheFor({ drawings }: Staging, pixels: number): SpriteCache {
  const key = `${pixels.toFixed(3)} ${drawings.length === 0 ? '' : JSON.stringify(drawings)}`;
  const cache = caches.get(key) ?? new SpriteCache({ sheet, fonts }, pixels);
  caches.delete(key);
  caches.set(key, cache);
  const [oldest] = caches.keys();
  if (caches.size > KEPT && oldest !== undefined) caches.delete(oldest);
  return cache;
}

/** Sharp enough for the eye, and never more than twice: a third pixel costs time and nobody sees it. */
const density = (): number => Math.min(2, Math.max(1.5, window.devicePixelRatio));

export function createCanvasStage(canvas: HTMLCanvasElement, staging: Staging, more: MoreArt | null): CanvasStage {
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('this browser has no canvas');
  const prepared = prepareStaging(staging);
  let size: {
    readonly frame: StoryFrame;
    readonly titleEnds: number | null;
    readonly pixels: number;
    readonly cache: SpriteCache;
  } | null = null;

  return {
    resize(frame, titleEnds) {
      const pixels = density();
      canvas.width = Math.round(frame.picture.width * pixels);
      canvas.height = Math.round(frame.height * pixels);
      size = { frame, titleEnds, pixels, cache: cacheFor(staging, pixels * frame.picture.unit) };
    },
    draw({ position, share, ground, time }) {
      const picture = pictureAt(prepared, position, share);
      if (size === null || !canDrawPicture(picture, more)) return false;
      const { frame, titleEnds, pixels, cache } = size;
      const { unit, inset } = frame.picture;
      // Beside the words the ground goes on to the foot of the page; above them it ends at its carved edge, and the words slide under it.
      const foot = frame.beside ? frame.height : Math.min(frame.height, ground + story.edge * unit);
      cache.nextFrame();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = story.colour.ground;
      context.fillRect(0, 0, canvas.width, Math.round(foot * pixels));
      context.save();
      context.setTransform(pixels * unit, 0, 0, pixels * unit, inset * pixels, ground * pixels);
      context.beginPath();
      // A picture that fills the canvas is painted a little past its sides, or a thin dark line shows where they are not whole pixels.
      const past = !frame.beside && inset === 0 ? 1 : 0;
      context.rect(-past, -ground / unit, STAGE_WIDTH + 2 * past, foot / unit);
      context.clip();
      const pen = new CanvasPen(context, cache, fonts);
      drawPicture(pen, picture, { above: ground / unit, titleEnds, time, more });
      context.restore();
      return true;
    },
    prepare(position) {
      const picture = pictureAt(prepared, position);
      if (size === null || !canDrawPicture(picture, more)) return;
      const { context: hidden } = sheet(4, 4);
      const above = (story.page.ground.quote * size.frame.height) / size.frame.picture.unit;
      drawPicture(new CanvasPen(hidden, size.cache, fonts), picture, { above, titleEnds: null, time: 0, more });
    },
  };
}

/** Tells whether the top of the picture is pale at a position; 0 is the cover. */
export function paleTopOf(staging: Staging): (position: number) => boolean {
  const prepared = prepareStaging(staging);
  return (position) => isPaleAtTop(pictureAt(prepared, position));
}

export { describeStaging } from '@knowscroll/scroll-model/stage';
