import type { PlaceName } from '@knowscroll/scroll-model/stage';
import type { PlaceArt } from './place.js';
import { road } from './road.js';

export const PLACE_ART: Partial<Record<PlaceName, PlaceArt>> = { road };
