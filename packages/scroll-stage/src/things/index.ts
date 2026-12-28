import type { ThingName } from '@knowscroll/scroll-model/stage';
import { bank } from './bank.js';
import { chimneys } from './chimneys.js';
import { house } from './house.js';
import { lighthouse } from './lighthouse.js';
import type { DrawThing } from './look.js';
import { mill } from './mill.js';
import { warehouse } from './warehouse.js';

export const THING_ART: Partial<Record<ThingName, DrawThing>> = {
  bank,
  chimneys,
  house,
  lighthouse,
  mill,
  warehouse,
};
