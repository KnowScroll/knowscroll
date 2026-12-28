import type { PlaceName } from '@knowscroll/scroll-model/stage';
import { beach } from './beach.js';
import { cliff } from './cliff.js';
import { desert } from './desert.js';
import { field } from './field.js';
import { forest } from './forest.js';
import { harbour } from './harbour.js';
import { ice } from './ice.js';
import { millTown } from './mill-town.js';
import { mountains } from './mountains.js';
import type { PlaceArt } from './place.js';
import { river } from './river.js';
import { road } from './road.js';
import { sea } from './sea.js';
import { square } from './square.js';
import { street } from './street.js';

export const PLACE_ART: Partial<Record<PlaceName, PlaceArt>> = {
  beach,
  cliff,
  desert,
  field,
  forest,
  harbour,
  ice,
  'mill-town': millTown,
  mountains,
  river,
  road,
  sea,
  square,
  street,
};
