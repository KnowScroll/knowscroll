import type { Staging, ThingName } from '@knowscroll/scroll-model/stage';

/**
 * The objects and machines. On the web their drawings are a file of their own (`more.ts`), because most covers show none of them. Their names
 * are here, apart from the drawings, so that a page knows at once whether it has to fetch that file.
 *
 * A new object or machine: its name here, its drawing in `objects/` or `machines/`. The types fail until both are there.
 */
const MORE_THINGS = [
  'anchor',
  'arrow',
  'ballot-box',
  'barrel',
  'basket',
  'bed',
  'bell',
  'book',
  'bottle',
  'bust',
  'camera',
  'candle',
  'cards',
  'chair',
  'clock',
  'cloth',
  'coat',
  'coins',
  'computer',
  'crane',
  'crate',
  'cup',
  'door',
  'doorknob',
  'gear',
  'generator',
  'gift',
  'gravestone',
  'gun',
  'hammer',
  'hat',
  'jar',
  'keg',
  'kettle',
  'key',
  'ladder',
  'lamp',
  'letter',
  'loom',
  'microscope',
  'model-engine',
  'needle',
  'paper',
  'paperclip',
  'pen',
  'plate',
  'press',
  'pump',
  'radio',
  'robot',
  'rope',
  'scales',
  'screen',
  'servers',
  'sewing-machine',
  'slot',
  'snow-globe',
  'spool',
  'spyglass',
  'steam-engine',
  'stove',
  'sword',
  'table',
  'telephone',
  'waterwheel',
] as const satisfies readonly ThingName[];
export type MoreThing = (typeof MORE_THINGS)[number];

const more: ReadonlySet<string> = new Set(MORE_THINGS);
export const isMoreThing = (name: ThingName): name is MoreThing => more.has(name);

/** Whether any picture of this staging shows an object or a machine. */
export const needsMoreThings = ({ stages }: Pick<Staging, 'stages'>): boolean =>
  stages.some(
    (stage) =>
      stage.kind === 'scene' && Object.values(stage.things).some((thing) => 'is' in thing && isMoreThing(thing.is)),
  );
