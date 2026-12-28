import type { ThingName } from '@knowscroll/scroll-model/stage';
import { bank } from './bank.js';
import { castle } from './castle.js';
import { chimneys } from './chimneys.js';
import { church } from './church.js';
import { house } from './house.js';
import { hut } from './hut.js';
import { lighthouse } from './lighthouse.js';
import type { DrawThing } from './look.js';
import { mill } from './mill.js';
import { palace } from './palace.js';
import { shop } from './shop.js';
import { tent } from './tent.js';
import { tower } from './tower.js';
import { tree } from './tree/index.js';
import { warehouse } from './warehouse.js';
import { windmill } from './windmill.js';

export const THING_ART: Partial<Record<ThingName, DrawThing>> = {
  bank,
  castle,
  chimneys,
  church,
  house,
  hut,
  lighthouse,
  mill,
  palace,
  shop,
  tent,
  tower,
  tree,
  warehouse,
  windmill,
};
