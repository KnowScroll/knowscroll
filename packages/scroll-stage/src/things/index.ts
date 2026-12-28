import type { ThingName } from '@knowscroll/scroll-model/stage';
import { boat } from './boat/index.js';
import { fire } from './fire.js';
import { flower } from './flower.js';
import { iceberg } from './iceberg.js';
import { island } from './island.js';
import type { DrawThing } from './look.js';
import { mountain } from './mountain/index.js';
import { rock } from './rock.js';

export const THING_ART: Partial<Record<ThingName, DrawThing>> = {
  boat,
  fire,
  flower,
  iceberg,
  island,
  mountain,
  rock,
};
