import {
  MIDDLE,
  settingOf,
  STAGE_WIDTH,
  type Between,
  type Light,
  type SceneFrame,
} from '@knowscroll/scroll-model/stage';
import { dot } from '../pen/marks.js';
import { chance } from '../pen/numbers.js';
import { paintAcross } from '../pen/paint-across.js';
import type { Pen } from '../pen/pen.js';
import { EMBER_RGB } from '../pen/tones.js';
import { drawGround } from '../places/ground.js';
import { PLACE_ART } from '../places/index.js';
import { PALETTES, SMOKE_SKY, type Palette } from '../places/palette.js';
import type { PlaceArt, PlaceView } from '../places/place.js';
import { drawBands } from '../places/sky.js';
import { drawPassersBy, standsBehindPassersBy } from './draw-passers-by.js';
import { drawShare } from './share/draw-share.js';
import { drawSupport } from './draw-support.js';
import { drawThing, ROLLING_SPEED } from './draw-thing.js';
import { drawWeatherBefore, drawWeatherBehind, smokiness } from './draw-weather.js';
import { drawNumberOnWall, drawWords } from './draw-words.js';
import { drawTitlePaper } from './sheet.js';
import type { FrameView } from './view.js';

/** Draws in the old light and then, over it, in the new one, while the light changes. */
function inLight(pen: Pen, light: Between<Light>, draw: (light: Light) => void): void {
  if (light.from === light.to || light.share <= 0.004) return draw(light.from);
  if (light.share >= 0.996) return draw(light.to);
  draw(light.from);
  pen.save();
  pen.fade(light.share);
  draw(light.to);
  pen.restore();
}

/** Comes closer to one point. The point ends in the middle of the picture. */
function throughCamera(pen: Pen, { camera }: SceneFrame, draw: () => void): void {
  pen.save();
  if (camera.zoom !== 1) {
    pen.translate(STAGE_WIDTH / 2, MIDDLE);
    pen.scale(camera.zoom);
    pen.translate(-camera.x, -camera.y);
  }
  draw();
  pen.restore();
}

export const HUSH = '#17140F';
/** The place goes dark behind somebody's words; only embers move. */
function hush(pen: Pen, amount: number, { above, time }: FrameView): void {
  if (amount <= 0.01) return;
  pen.save();
  pen.fade(amount * 0.93);
  paintAcross(pen, HUSH, -above - 2, above + 4);
  pen.restore();
  pen.save();
  pen.fade(amount);
  pen.glow(STAGE_WIDTH / 2, 10, 250, EMBER_RGB, 0.34 + Math.sin(time * 3.1) * 0.03);
  for (let ember = 0; ember < 22; ember += 1) {
    const rise = (time * (0.05 + chance(ember) * 0.07) + chance(ember + 2)) % 1;
    const x = STAGE_WIDTH / 2 + (chance(ember + 9) - 0.5) * 330 + Math.sin(rise * 9 + ember) * 14;
    pen.save();
    pen.fade((1 - rise) * (0.5 + 0.5 * Math.sin(time * 6 + ember)));
    dot(pen, x, -rise * 230, 1 + chance(ember + 4), '#FFB02E');
    pen.restore();
  }
  pen.restore();
}

const artOf = ({ place }: SceneFrame): PlaceArt => PLACE_ART[place];
const paletteOf = ({ light }: SceneFrame): Palette => PALETTES[light.share < 0.5 ? light.from : light.to];
const panOf = (frame: SceneFrame, view: FrameView): number => frame.pan + frame.rolling * view.time * ROLLING_SPEED;

function drawBackdrop(pen: Pen, frame: SceneFrame, view: FrameView, placeView: (light: Light) => PlaceView): void {
  const art = artOf(frame);
  inLight(pen, frame.light, (light) => art.back(pen, placeView(light)));
  const smoke = smokiness(frame.weather);
  if (smoke > 0.01 && art.ground !== 'none') {
    pen.save();
    pen.fade(smoke);
    drawBands(pen, 'smoke', SMOKE_SKY);
    pen.restore();
  }
  drawWeatherBehind(pen, frame.weather, view, paletteOf(frame));
}

export function drawScene(pen: Pen, frame: SceneFrame, view: FrameView): void {
  // A hundred people cover the whole picture: nothing is drawn behind them.
  if (frame.share?.alpha === 1) return drawShare(pen, frame.share, view, frame);
  const art = artOf(frame);
  const palette = paletteOf(frame);
  const placeView = (light: Light): PlaceView => ({
    light,
    palette: PALETTES[light],
    sky: frame.sky,
    pan: panOf(frame, view),
    time: view.time,
    above: view.above,
  });
  drawBackdrop(pen, frame, view, placeView);
  throughCamera(pen, frame, () => inLight(pen, frame.light, (light) => art.scenery?.(pen, placeView(light))));
  const wall = settingOf(frame.place) === 'indoors' ? palette.wall : undefined;
  if (wall !== undefined) drawTitlePaper(pen, wall, frame.titled, view);
  // The number hangs before the shelves and the roofs, and behind the things of the story.
  if (wall === undefined) drawWords(pen, frame.number, palette.number);
  else drawNumberOnWall(pen, frame.number, palette.number, wall);
  throughCamera(pen, frame, () => {
    for (const support of frame.supports) drawSupport(pen, support);
    for (const thing of frame.things) if (standsBehindPassersBy(thing)) drawThing(pen, thing, view, frame.year);
    drawPassersBy(pen, frame, view);
    for (const thing of frame.things) if (!standsBehindPassersBy(thing)) drawThing(pen, thing, view, frame.year);
    inLight(pen, frame.light, (light) => art.front?.(pen, placeView(light)));
  });
  if (frame.share !== null) drawShare(pen, frame.share, view, frame);
  drawWeatherBefore(pen, frame.weather, view, palette);
  hush(pen, frame.hushed, view);
}

/** The dark ground and the name that stands on it. It is drawn after everything else and does not tear with the picture. */
export function drawSceneGround(pen: Pen, frame: SceneFrame, view: FrameView): void {
  drawGround(pen, artOf(frame).ground === 'grass' ? 'grass' : 'bare', paletteOf(frame).groundCut, panOf(frame, view));
  drawWords(pen, frame.label);
}
