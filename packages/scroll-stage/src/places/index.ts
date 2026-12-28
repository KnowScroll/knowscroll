import type { PlaceName } from '@knowscroll/scroll-model/stage';
import { beach } from './beach.js';
import { bedroom } from './bedroom.js';
import { cliff } from './cliff.js';
import { desert } from './desert.js';
import { factory } from './factory.js';
import { field } from './field.js';
import { forest } from './forest.js';
import { hall } from './hall.js';
import { harbour } from './harbour.js';
import { ice } from './ice.js';
import { laboratory } from './laboratory.js';
import { millTown } from './mill-town.js';
import { mountains } from './mountains.js';
import { office } from './office.js';
import type { PlaceArt } from './place.js';
import { river } from './river.js';
import { road } from './road.js';
import { room } from './room.js';
import { sea } from './sea.js';
import { square } from './square.js';
import { street } from './street.js';
import { study } from './study.js';
import { workshop } from './workshop.js';

export const PLACE_ART: Partial<Record<PlaceName, PlaceArt>> = {
  beach,
  bedroom,
  cliff,
  desert,
  factory,
  field,
  forest,
  hall,
  harbour,
  ice,
  laboratory,
  'mill-town': millTown,
  mountains,
  office,
  river,
  road,
  room,
  sea,
  square,
  street,
  study,
  workshop,
};
