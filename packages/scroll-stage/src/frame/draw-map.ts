import { cameraFurther, isDry, MIDDLE_OF_MAP, type MapFrame } from '@knowscroll/scroll-model/stage';
import { drawIslet, drawLand, groundOf } from '../map/land.js';
import { hut } from '../map/buildings.js';
import { MAP_COLOURS } from '../map/colours.js';
import { drawTown } from '../map/town.js';
import { drawJoins, drawTravel } from '../map/ways.js';
import { TAU } from '../pen/numbers.js';
import { paintAcross } from '../pen/paint-across.js';
import type { Pen } from '../pen/pen.js';
import { drawWords } from './draw-words.js';
import { drawTitlePaper, sizeUnderTitle } from './sheet.js';
import type { FrameView } from './view.js';

/** Places seen from above: the land, what is built on it, who travels over it, and the names. */
export function drawMap(pen: Pen, frame: MapFrame, view: FrameView): void {
  const { time, above } = view;
  const colours = MAP_COLOURS[frame.light];
  const { x, y, zoom } = cameraFurther(frame.camera, sizeUnderTitle(frame.highest, frame.titled, view));
  const ground = groundOf(frame.land, colours);
  // While the camera is far away for the title of a cover, the picture may reach higher than the land is drawn.
  paintAcross(pen, ground, -above - 2, above + 2);
  pen.save();
  pen.translate(MIDDLE_OF_MAP.x, MIDDLE_OF_MAP.y);
  pen.scale(zoom);
  pen.translate(-x, -y);
  drawLand(pen, frame, colours);
  for (const place of frame.places) {
    if (isDry(frame.land, place, frame.bays)) continue;
    pen.save();
    pen.fade(place.alpha);
    drawIslet(pen, place, place.scale, colours);
    pen.restore();
  }
  for (const village of frame.villages) hut(pen, village.x, village.y, 0.72, colours.house, colours.roof);
  drawRing(pen, frame.ring, colours.words);
  drawJoins(pen, frame.joins, time);
  for (const place of frame.places) {
    pen.save();
    pen.fade(place.alpha);
    pen.translate(place.x, place.y);
    pen.scale(place.scale);
    drawTown(pen, place, time, colours);
    pen.restore();
  }
  drawTravel(pen, frame.travel, time, colours);
  for (const name of frame.names) drawWords(pen, name, colours.words, colours.around);
  if (frame.ring !== null) drawWords(pen, frame.ring.words, colours.words, colours.around);
  pen.restore();
  drawTitlePaper(pen, ground, frame.titled, view);
  drawWords(pen, frame.number, colours.number);
}

/** The ring closes as its paragraph comes, from its lowest point round. */
function drawRing(pen: Pen, ring: MapFrame['ring'], colour: string): void {
  if (ring === null) return;
  pen.save();
  pen.beginPath();
  pen.ellipse(ring.x, ring.y, ring.rx, ring.ry, 0, TAU / 4, TAU / 4 + TAU * ring.alpha);
  pen.stroke(colour, 1.8, [7, 6]);
  pen.restore();
}
