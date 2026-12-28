import type { ThingName } from '@knowscroll/scroll-model/stage';
import { bank } from './bank.js';
import { boat } from './boat/index.js';
import { bridge } from './bridge/index.js';
import { cart } from './cart.js';
import { castle } from './castle.js';
import { chimneys } from './chimneys.js';
import { church } from './church.js';
import { coach } from './coach.js';
import { crowd } from './crowd.js';
import { fire } from './fire.js';
import { flag } from './flag.js';
import { flower } from './flower.js';
import { gate } from './gate.js';
import { hand } from './hand/index.js';
import { horse } from './horse.js';
import { house } from './house.js';
import { hut } from './hut.js';
import { lighthouse } from './lighthouse.js';
import type { DrawThing } from './look.js';
import { mill } from './mill.js';
import { OBJECT_ART } from './objects/index.js';
import { palace } from './palace.js';
import { person } from './person/index.js';
import { portrait } from './portrait/index.js';
import { rider } from './rider.js';
import { rock } from './rock.js';
import { sheaves } from './sheaves.js';
import { shop } from './shop.js';
import { strongbox } from './strongbox.js';
import { tent } from './tent.js';
import { tower } from './tower.js';
import { town } from './town/index.js';
import { tree } from './tree/index.js';
import { wall } from './wall.js';
import { warehouse } from './warehouse.js';
import { windmill } from './windmill.js';

export const THING_ART: Partial<Record<ThingName, DrawThing>> = {
  ...OBJECT_ART,
  bank,
  boat,
  bridge,
  cart,
  castle,
  chimneys,
  church,
  coach,
  crowd,
  fire,
  flag,
  flower,
  gate,
  hand,
  horse,
  house,
  hut,
  lighthouse,
  mill,
  palace,
  person,
  portrait,
  rider,
  rock,
  sheaves,
  shop,
  strongbox,
  tent,
  tower,
  town,
  tree,
  wall,
  warehouse,
  windmill,
};
