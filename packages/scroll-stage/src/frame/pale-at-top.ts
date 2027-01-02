import { settingOf, type Picture, type StageFrame } from '@knowscroll/scroll-model/stage';
import { MAP_COLOURS } from '../map/colours.js';
import { PAPER } from '../pen/tones.js';
import { PALETTES, SMOKE_SKY } from '../places/palette.js';
import { HUSH } from './draw-scene.js';
import { smokiness } from './draw-weather.js';
import { SHEETS } from './sheet.js';

/** The colour high up in the picture, where the title of a cover stands and the phone shows its clock. */
function colourAtTop(frame: StageFrame): string {
  switch (frame.kind) {
    case 'sketch':
      return SHEETS[frame.sheet].wash;
    case 'map':
      return MAP_COLOURS[frame.light].sky;
    case 'scene': {
      if (frame.hushed > 0.5) return HUSH;
      if (frame.share !== null && frame.share.alpha > 0.5) return PAPER;
      const palette = PALETTES[frame.light.share < 0.5 ? frame.light.from : frame.light.to];
      if (settingOf(frame.place) === 'indoors') return palette.wall;
      return (smokiness(frame.weather) > 0.5 ? SMOKE_SKY : palette.sky)[0]?.[1] ?? palette.wall;
    }
  }
}

/** How light a colour looks, 0 to 1 (the relative luminance of WCAG). */
function luminance(colour: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const share = Number.parseInt(colour.slice(at, at + 2), 16) / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Whether what stands on the top of the picture has to be dark: on a pale sky, a pale wall or paper. */
export const isPaleAtTop = ({ under }: Picture): boolean => luminance(colourAtTop(under)) > 0.18;
