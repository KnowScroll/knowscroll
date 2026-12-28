import type { PlaceName } from '@knowscroll/scroll-model/stage';
import { desert } from './desert.js';
import { field } from './field.js';
import { forest } from './forest.js';
import { millTown } from './mill-town.js';
import { mountains } from './mountains.js';
import type { PlaceArt } from './place.js';
import { river } from './river.js';
import { road } from './road.js';
import { square } from './square.js';
import { street } from './street.js';

export const PLACE_ART: Partial<Record<PlaceName, PlaceArt>> = {
  desert,
  field,
  forest,
  'mill-town': millTown,
  mountains,
  river,
  road,
  square,
  street,
};
