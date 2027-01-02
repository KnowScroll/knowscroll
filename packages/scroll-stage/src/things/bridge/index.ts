import type { DrawThing } from '../look.js';
import { ironMiddle, ironSides } from './iron.js';
import { stoneCrown, stoneSides } from './stone.js';

const AREA = { left: -186, top: -112, width: 372, height: 130 };

export const bridge: DrawThing = (pen, look) => {
  const { tones } = look;
  const broken = look.is('broken');
  const iron = look.look === 'iron';
  const name = iron ? 'iron bridge' : 'stone bridge';
  pen.sprite(`${name} ${tones.ink}`, AREA, look.detail, (sheet) => (iron ? ironSides : stoneSides)(sheet, tones));
  const middle = iron ? ironMiddle : stoneCrown;
  if (broken > 0 && broken < 1) middle(pen, broken, tones);
  else pen.sprite(`${name} middle ${broken} ${tones.ink}`, AREA, look.detail, (sheet) => middle(sheet, broken, tones));
};
