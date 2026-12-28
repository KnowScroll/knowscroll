import type { PlaceName } from '@knowscroll/scroll-model/stage';
import { field } from './field.js';
import { millTown } from './mill-town.js';
import type { PlaceArt } from './place.js';
import { river } from './river.js';
import { road } from './road.js';
import { street } from './street.js';

export const PLACE_ART: Partial<Record<PlaceName, PlaceArt>> = {
  field,
  'mill-town': millTown,
  river,
  road,
  street,
};
