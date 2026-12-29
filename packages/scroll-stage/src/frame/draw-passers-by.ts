import {
  isOfYear,
  lookInYear,
  STAGE_WIDTH,
  THINGS,
  type Light,
  type PlacedThing,
  type PlaceName,
  type SceneFrame,
  type ThingEntry,
  yearsOf,
} from '@knowscroll/scroll-model/stage';
import { chance, clamp } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { PALE_TONES, type Tones } from '../pen/tones.js';
import { drawPerson } from '../things/person/index.js';
import type { FrameView } from './view.js';

/** Where people pass whatever else happens. Everywhere else an empty place stays empty, because that may be the story. */
const LIVELY: ReadonlySet<PlaceName> = new Set(['street', 'square', 'mill-town', 'harbour']);
/** They are paler than anybody in the story and smaller, so that no one takes them for part of it. */
const TONES: Readonly<Record<Light, Tones | null>> = {
  dawn: PALE_TONES,
  day: PALE_TONES,
  dusk: { ...PALE_TONES, ink: '#8C8570' },
  // At night they have gone home.
  night: null,
};
/** Who passes when nothing says otherwise: people of the later nineteenth century. */
const PEOPLE = ['gentleman', 'woman', 'worker', 'lady', 'man'] as const;
const OF_TODAY = ['modern-man', 'modern-woman', 'modern-shopper', 'modern-man', 'modern-woman'] as const;
const SIZE = 1.1;
const STRIDE = { length: 27, drawings: 6 };
/** The way they walk is longer than the picture is wide, so that one is not back as soon as they are gone. */
const WAY = STAGE_WIDTH + 190;

/** Houses stand behind those who pass; everything else in the story stands before them. */
export function standsBehindPassersBy({ draw }: PlacedThing): boolean {
  if (draw.kind !== 'library') return false;
  const { outside, travels, rest }: ThingEntry = THINGS[draw.name];
  return outside === true && travels !== true && rest === 'ground';
}

const fits = (look: string, year: number): boolean => isOfYear(yearsOf('person', look), year);

/** Who walks by, by the same table of years that holds the things of a story to their time. */
export function passersByOf({ year, ofToday }: Pick<SceneFrame, 'year' | 'ofToday'>): readonly string[] {
  if (ofToday) return OF_TODAY;
  if (year === undefined) return PEOPLE;
  if (year > 1950) return OF_TODAY;
  // Villagers are the earliest people drawn for a street: before their time it stays empty.
  if (year < 1650 && !fits('villager', year)) return [];
  // Each is met in the clothes of the year; whoever has none for it stays at home.
  return PEOPLE.map((look) => lookInYear('person', look, year) ?? look).filter((look) => fits(look, year));
}

export function drawPassersBy(pen: Pen, frame: SceneFrame, { time }: FrameView): void {
  const { place, light, camera, weather } = frame;
  const tones = TONES[light.share < 0.5 ? light.from : light.to];
  // They would be giants when the picture comes close, and nobody strolls through a storm.
  const seen = clamp(1 - (camera.zoom - 1.1) / 0.4) * (weather.to === 'storm' ? 1 - weather.share : 1);
  if (!LIVELY.has(place) || tones === null || seen <= 0.01) return;
  pen.save();
  pen.fade(seen);
  passersByOf(frame).forEach((look, index) => {
    const direction = index % 2 === 0 ? 1 : -1;
    const gone = time * (9 + chance(index) * 6);
    const at = chance(index + 40) * WAY + direction * gone;
    const x = (((at % WAY) + WAY) % WAY) - 90;
    const frame = Math.floor(((gone / SIZE / STRIDE.length) % 1) * STRIDE.drawings);
    const size = SIZE * (0.9 + chance(index + 5) * 0.14);
    pen.save();
    pen.translate(x, 1);
    pen.scale(size * direction, size);
    pen.sprite(
      `passer-by ${look} ${tones.ink} ${String(frame)}`,
      { left: -26, top: -68, width: 52, height: 72 },
      SIZE,
      (sheet) =>
        drawPerson(sheet, {
          look,
          is: (state) => (state === 'walking' ? 1 : 0),
          time: 0,
          travelled: (frame / STRIDE.drawings) * STRIDE.length,
          seed: 0,
          tones,
        }),
    );
    pen.restore();
  });
  pen.restore();
}
