import { settingOf, type Picture, type StageFrame } from '@knowscroll/scroll-model/stage';
import { MAP_COLOURS } from '../map/colours.js';
import { PALETTES, SMOKE_SKY } from '../places/palette.js';
import { smokiness } from './draw-weather.js';
import { SHEETS } from './sheet.js';

/** The colour high up in the picture, where the title of a cover stands. */
function colourAtTop(frame: StageFrame): string {
  switch (frame.kind) {
    case 'bench':
    case 'sketch':
      return SHEETS[frame.sheet].wash;
    case 'map':
      return MAP_COLOURS[frame.light].sky;
    case 'scene': {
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

/** Whether the title on a cover has to be dark: it stands on the sky or the wall of the first picture. */
export const isPaleBehindTitle = ({ under }: Picture): boolean => luminance(colourAtTop(under)) > 0.18;
