import { STAGE_WIDTH, type Between, type Weather } from '@knowscroll/scroll-model/stage';
import { dot, gouge, puff } from '../pen/marks.js';
import { chance, mix } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import type { Palette } from '../places/palette.js';
import type { FrameView } from './view.js';

/** How much each weather has of cloud, falling water, snow and fog. */
const MADE_OF: Readonly<
  Record<Weather, { readonly cloud: number; readonly wet: number; readonly snow: number; readonly fog: number }>
> = {
  clear: { cloud: 0, wet: 0, snow: 0, fog: 0 },
  rain: { cloud: 0.8, wet: 0.6, snow: 0, fog: 0 },
  storm: { cloud: 1, wet: 1, snow: 0, fog: 0 },
  snow: { cloud: 0.5, wet: 0, snow: 1, fog: 0 },
  fog: { cloud: 0.3, wet: 0, snow: 0, fog: 1 },
  smoke: { cloud: 1, wet: 0, snow: 0, fog: 0 },
};
const amount = (weather: Between<Weather>, of: keyof (typeof MADE_OF)[Weather]): number =>
  mix(MADE_OF[weather.from][of], MADE_OF[weather.to][of], weather.share);

export const smokiness = (weather: Between<Weather>): number =>
  mix(weather.from === 'smoke' ? 1 : 0, weather.to === 'smoke' ? 1 : 0, weather.share);

function rain(pen: Pen, wet: number, { above, time }: FrameView, colour: string): void {
  pen.save();
  pen.fade(0.75);
  pen.beginPath();
  for (let drop = 0; drop < 110 * wet; drop += 1) {
    const fall = (chance(drop) + time * (1.1 + chance(drop + 50) * 0.5)) % 1;
    const x = chance(drop + 9) * (STAGE_WIDTH + 90) - fall * 60;
    gouge(pen, x, -above + fall * above, 15 + chance(drop + 3) * 14, 0.6, 1.76);
  }
  pen.fill(colour);
  pen.restore();
}

function snowfall(pen: Pen, snow: number, { above, time }: FrameView): void {
  for (let flake = 0; flake < 90 * snow; flake += 1) {
    const fall = (chance(flake) + time * (0.05 + chance(flake + 50) * 0.05)) % 1;
    const x = chance(flake + 9) * STAGE_WIDTH + Math.sin(time * 0.7 + flake) * 8;
    dot(pen, x, -above + fall * above, 0.9 + chance(flake + 4) * 1.5, '#F7F0DF');
  }
}

interface Bank {
  readonly y: number;
  readonly size: number;
  readonly colour: string;
  readonly alpha: number;
  readonly time: number;
}
/** Soft banks that drift by: clouds and smoke under the sky, fog along the ground. */
function banks(pen: Pen, { y, size, colour, alpha, time }: Bank): void {
  for (let index = 0; index < 9; index += 1) {
    const x = ((((chance(index) * 560 + time * (3 + chance(index + 5) * 4)) % 560) + 560) % 560) - 74;
    pen.save();
    pen.fade(0.5 * alpha);
    pen.translate(x, y - chance(index + 20) * size * 0.9);
    pen.scale((size * (0.8 + chance(index + 30) * 0.6)) / 38, (size * 0.42) / 38);
    puff(pen, colour, index & 1);
    pen.restore();
  }
}

/** Weather behind the things: a sky full of cloud or smoke. */
export function drawWeatherBehind(pen: Pen, weather: Between<Weather>, view: FrameView, palette: Palette): void {
  const cloud = amount(weather, 'cloud');
  if (cloud <= 0.01) return;
  const smoky = smokiness(weather) > 0.5;
  banks(pen, { y: -296, size: 84, colour: smoky ? '#6B655A' : palette.cloud, alpha: cloud, time: view.time });
  banks(pen, {
    y: -232,
    size: 58,
    colour: smoky ? '#8A8069' : palette.cloud,
    alpha: cloud,
    time: view.time * 1.6 + 40,
  });
}

/** Weather before the things: what falls, and fog at their feet. */
export function drawWeatherBefore(pen: Pen, weather: Between<Weather>, view: FrameView, palette: Palette): void {
  const wet = amount(weather, 'wet');
  if (wet > 0.01) rain(pen, wet, view, palette.disc === 'moon' ? '#7D8E9A' : '#EFE6D0');
  const snow = amount(weather, 'snow');
  if (snow > 0.01) snowfall(pen, snow, view);
  const fog = amount(weather, 'fog');
  const colour = palette.disc === 'moon' ? '#55636F' : '#DDD3BA';
  if (fog > 0.01) banks(pen, { y: -6, size: 92, colour, alpha: fog, time: view.time });
}
