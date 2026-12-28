import type { ThingName } from '@knowscroll/scroll-model/stage';
import { bank } from './bank.js';
import { castle } from './castle.js';
import { chimneys } from './chimneys.js';
import { church } from './church.js';
import { house } from './house.js';
import { lighthouse } from './lighthouse.js';
import type { DrawThing } from './look.js';
import { mill } from './mill.js';
import { palace } from './palace.js';
import { tower } from './tower.js';
import { warehouse } from './warehouse.js';

export const THING_ART: Partial<Record<ThingName, DrawThing>> = {
  bank,
  castle,
  chimneys,
  church,
  house,
  lighthouse,
  mill,
  palace,
  tower,
  warehouse,
};
