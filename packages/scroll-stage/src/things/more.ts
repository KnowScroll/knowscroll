import type { DrawThing } from './look.js';
import { MACHINE_ART } from './machines/index.js';
import type { MoreThing } from './more-names.js';
import { OBJECT_ART } from './objects/index.js';

/** The drawings of the objects and machines: the entry `@knowscroll/scroll-stage/more-things`. */
export const MORE_ART: MoreArt = { ...MACHINE_ART, ...OBJECT_ART };
export type MoreArt = Readonly<Record<MoreThing, DrawThing>>;
