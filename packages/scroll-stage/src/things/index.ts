import type { ThingName } from '@knowscroll/scroll-model/stage';
import { bank } from './bank.js';
import { cart } from './cart.js';
import { chimneys } from './chimneys.js';
import { coach } from './coach.js';
import { crowd } from './crowd.js';
import { flag } from './flag.js';
import { hand } from './hand/index.js';
import { horse } from './horse.js';
import { house } from './house.js';
import { lighthouse } from './lighthouse.js';
import type { DrawThing } from './look.js';
import { mill } from './mill.js';
import { person } from './person/index.js';
import { portrait } from './portrait/index.js';
import { rider } from './rider.js';
import { sheaves } from './sheaves.js';
import { strongbox } from './strongbox.js';
import { warehouse } from './warehouse.js';

export const THING_ART: Partial<Record<ThingName, DrawThing>> = {
  bank,
  cart,
  chimneys,
  coach,
  crowd,
  flag,
  hand,
  horse,
  house,
  lighthouse,
  mill,
  person,
  portrait,
  rider,
  sheaves,
  strongbox,
  warehouse,
};
