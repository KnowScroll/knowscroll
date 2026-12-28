import { blob } from '../../pen/marks.js';
import { clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { DrawThing } from '../look.js';
import { wardrobeOf, type Wardrobe } from '../person/index.js';
import { drawBust, drawRuff } from './bust.js';
import { drawFace, drawSpectacles, type Mood } from './features.js';
import { drawBeard, drawHairBehind, drawHairOver } from './hair.js';
import { drawBigHat } from './hats.js';
import { ageOf, FEATURES, outlineOf } from './profile.js';

const SLIPPING: ReadonlySet<Wardrobe['hat']> = new Set([
  'felt',
  'cap',
  'top',
  'tricorn',
  'bicorne',
  'sailor',
  'straw',
  'wide',
  'souwester',
]);

function drawHead(pen: Pen, wardrobe: Wardrobe, mood: Mood, asleep: number, tones: Tones): void {
  const age = ageOf(wardrobe);
  const features = FEATURES[age];
  drawHairBehind(pen, wardrobe, tones);
  blob(pen, outlineOf(features, mood.shout), tones.ink);
  drawFace(pen, features, age, mood, tones);
  drawHairOver(pen, wardrobe, tones);
  if (wardrobe.beard !== 'none') drawBeard(pen, wardrobe.beard, mood.shout, tones);
  if (wardrobe.extras.includes('glasses')) drawSpectacles(pen, tones);
  // A sleeper's hat slips down over the eyes; what is tied or strapped on stays.
  const slip = SLIPPING.has(wardrobe.hat) ? asleep : 0;
  pen.save();
  pen.translate(slip * 5, slip * 9);
  pen.rotate(slip * 0.2);
  drawBigHat(pen, wardrobe, tones);
  pen.restore();
}

export const portrait: DrawThing = (pen, look) => {
  const wardrobe = wardrobeOf(look.look);
  const asleep = look.is('asleep');
  const down = look.is('looking-down');
  const shout = look.is('shouting');
  const breath = Math.sin(look.time * 1.4) * 0.5;
  // A sleeper's jaw hangs a little and opens with each breath.
  const mood: Mood = {
    eye: clamp(1 - asleep - down * 0.55 - shout * 0.1),
    shout: shout + asleep * (0.2 + breath * 0.08),
  };
  // The head turns on the neck: down to look, back in sleep, up and out to shout. So unlike states never look alike.
  const tilt = down * 0.4 - asleep * (0.3 + breath * 0.02) - shout * 0.12;
  pen.save();
  drawRuff(pen, wardrobe, look.tones);
  pen.translate(-3 + shout * 2 + down * 2 - asleep * 2, -26 + asleep * (2 + breath * 0.6));
  pen.rotate(tilt);
  pen.translate(3, 26);
  drawHead(pen, wardrobe, mood, asleep, look.tones);
  pen.restore();
  drawBust(pen, wardrobe, look.tones);
};
