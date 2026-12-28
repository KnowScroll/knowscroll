import type { ThingName } from '@knowscroll/scroll-model/stage';
import { bank } from './bank.js';
import { boat } from './boat/index.js';
import { cart } from './cart.js';
import { chimneys } from './chimneys.js';
import { coach } from './coach.js';
import { crowd } from './crowd.js';
import { fire } from './fire.js';
import { flag } from './flag.js';
import { flower } from './flower.js';
import { hand } from './hand/index.js';
import { horse } from './horse.js';
import { house } from './house.js';
import { lighthouse } from './lighthouse.js';
import type { DrawThing } from './look.js';
import { mill } from './mill.js';
import { MACHINE_ART } from './machines/index.js';
import { OBJECT_ART } from './objects/index.js';
import { person } from './person/index.js';
import { portrait } from './portrait/index.js';
import { rider } from './rider.js';
import { rock } from './rock.js';
import { sheaves } from './sheaves.js';
import { strongbox } from './strongbox.js';
import { warehouse } from './warehouse.js';

export const THING_ART: Partial<Record<ThingName, DrawThing>> = {
  ...MACHINE_ART,
  ...OBJECT_ART,
  bank,
  boat,
  cart,
  chimneys,
  coach,
  crowd,
  fire,
  flag,
  flower,
  hand,
  horse,
  house,
  lighthouse,
  mill,
  person,
  portrait,
  rider,
  rock,
  sheaves,
  strongbox,
  warehouse,
};
