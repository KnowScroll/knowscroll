/**
 * Draws the stage of a Scroll. Give it a pen, what to show (`pictureAt` of the scroll-model) and how high the picture is. The pen that
 * writes SVG is `@knowscroll/scroll-stage/svg`: a browser has a canvas and does without it.
 */
export { canDrawPicture, drawPicture } from './frame/draw-picture.js';
export { isPaleAtTop } from './frame/pale-at-top.js';
export type { FrameView } from './frame/view.js';
export { CanvasPen, SpriteCache, type Canvas2D, type CanvasTools, type Sheet } from './pen/canvas-pen.js';
export type { Pen } from './pen/pen.js';
