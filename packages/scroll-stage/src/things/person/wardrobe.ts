import type { PERSON_LOOKS } from '@knowscroll/scroll-model/stage';

/** What a person wears and carries: the body under it is the same for everyone. */
export type Coat =
  | 'jacket'
  | 'tails'
  | 'shirt'
  | 'military'
  | 'sailor'
  | 'hoodie'
  | 'smock'
  | 'armour'
  | 'greatcoat'
  | 'labcoat'
  | 'cape'
  | 'dress'
  | 'girl-dress'
  | 'bustle'
  | 'crinoline'
  | 'gown'
  | 'habit'
  | 'royal'
  | 'sweater'
  | 'jumper'
  | 'robe'
  | 'frockcoat'
  | 'tunic'
  | 'toga'
  | 'surcoat'
  | 'gambeson'
  | 'fieldcoat'
  | 'tee'
  | 'skirted'
  | 'bodice'
  | 'hooded'
  | 'kirtle'
  | 'battledress';
export type Hat =
  | 'none'
  | 'felt'
  | 'top'
  | 'cap'
  | 'chef'
  | 'straw'
  | 'wide'
  | 'tricorn'
  | 'shako'
  | 'bicorne'
  | 'crest'
  | 'souwester'
  | 'crown'
  | 'diadem'
  | 'scarf'
  | 'plumed'
  | 'bonnet'
  | 'sailor'
  | 'kettle'
  | 'galea'
  | 'helm'
  | 'veil'
  | 'ballcap'
  | 'mobcap'
  | 'hood'
  | 'headcloth'
  | 'kepi'
  | 'steel'
  | 'combat';
export type Hair =
  'short' | 'bun' | 'long' | 'plaits' | 'tonsure' | 'bald' | 'tousled' | 'ponytail' | 'silver' | 'queue' | 'wig';
export type Held =
  | 'nothing'
  | 'cane'
  | 'stick'
  | 'bundle'
  | 'musket'
  | 'spear'
  | 'lantern'
  | 'fork'
  | 'ladle'
  | 'flask'
  | 'sceptre'
  | 'parasol'
  | 'phone'
  | 'basket'
  | 'clasp'
  | 'pike'
  | 'longsword'
  | 'shopping'
  | 'filming'
  | 'amphora'
  | 'rifle'
  | 'carbine';

export type Extra =
  | 'apron'
  | 'glasses'
  | 'sword'
  | 'braces'
  | 'satchel'
  | 'mask'
  | 'shawl'
  | 'epaulettes'
  | 'earring'
  | 'scutum'
  | 'heater'
  | 'backpack'
  | 'crossbelts'
  | 'webbing';

export interface Wardrobe {
  readonly coat: Coat;
  readonly hat: Hat;
  readonly hair: Hair;
  /** A full beard is large enough to be seen on a small figure. */
  readonly beard: 'none' | 'dark' | 'white' | 'full';
  readonly feet: 'shoe' | 'boot' | 'sandal' | 'trainer' | 'buckled';
  readonly held: Held;
  /** Small things that tell one look from another. */
  readonly extras: readonly Extra[];
  /** Height against a grown man, size of the head against the body, and how bent the back is, in degrees. */
  readonly height: number;
  readonly head: number;
  readonly stoop: number;
}

const GROWN: Wardrobe = {
  coat: 'jacket',
  hat: 'none',
  hair: 'short',
  beard: 'none',
  feet: 'shoe',
  held: 'nothing',
  extras: [],
  height: 1,
  head: 1,
  stoop: 0,
};

export const wears = (changes: Partial<Wardrobe>): Wardrobe => ({ ...GROWN, ...changes });
const CHILD = { height: 0.68, head: 1.22 };

export type PersonLook = (typeof PERSON_LOOKS)[number];

/** Who is only ever met in a crowd. */
export type Folk =
  | 'ancient-man'
  | 'ancient-elder'
  | 'ancient-woman'
  | 'ancient-matron'
  | 'ancient-child'
  | 'village-child'
  | 'legionary'
  | 'centurion'
  | 'pikeman'
  | 'footman'
  | 'modern-walker'
  | 'modern-shopper'
  | 'modern-filmer'
  | 'modern-child';

export const WARDROBES: Readonly<Record<PersonLook | Folk, Wardrobe>> = {
  man: wears({ hat: 'felt' }),
  woman: wears({ coat: 'dress', hair: 'bun', held: 'basket', extras: ['apron'], height: 0.96 }),
  gentleman: wears({ coat: 'tails', hat: 'top', held: 'cane' }),
  lady: wears({ coat: 'bustle', hat: 'plumed', hair: 'bun', held: 'parasol', extras: ['earring'], height: 0.97 }),
  // A bonnet, a narrow waist and a skirt as wide as a bell; nothing in her hands but each other.
  'lady-1800s': wears({ coat: 'crinoline', hat: 'bonnet', hair: 'bun', held: 'clasp', height: 0.97 }),
  worker: wears({ coat: 'shirt', hat: 'cap', feet: 'boot', extras: ['braces'] }),
  cook: wears({ coat: 'shirt', hat: 'chef', held: 'ladle', extras: ['apron'] }),
  boy: wears({ hat: 'cap', ...CHILD }),
  girl: wears({ coat: 'girl-dress', hair: 'plaits', ...CHILD }),
  'old-man': wears({ coat: 'frockcoat', hair: 'silver', beard: 'white', held: 'stick', height: 0.95, stoop: 26 }),
  'old-woman': wears({
    coat: 'dress',
    hat: 'scarf',
    held: 'stick',
    extras: ['shawl'],
    height: 0.9,
    stoop: 19,
  }),
  traveller: wears({ coat: 'cape', hat: 'wide', feet: 'boot', held: 'bundle' }),
  sailor: wears({ coat: 'sailor', hat: 'sailor' }),
  soldier: wears({ coat: 'military', hat: 'shako', feet: 'boot', held: 'musket' }),
  // The plain field dress of the later nineteenth century, of no one army: no plume, no white belts, no badge.
  'soldier-1800s': wears({ coat: 'fieldcoat', hat: 'kepi', feet: 'boot', held: 'musket' }),
  officer: wears({ coat: 'tails', hat: 'bicorne', feet: 'boot', extras: ['sword', 'epaulettes'] }),
  roman: wears({ coat: 'armour', hat: 'crest', feet: 'sandal', held: 'spear' }),
  keeper: wears({
    coat: 'greatcoat',
    hat: 'souwester',
    beard: 'dark',
    feet: 'boot',
    held: 'lantern',
  }),
  scientist: wears({ coat: 'labcoat', hair: 'tousled', held: 'flask', extras: ['glasses'] }),
  king: wears({ coat: 'royal', hat: 'crown', beard: 'full', held: 'sceptre' }),
  queen: wears({ coat: 'gown', hat: 'diadem', hair: 'bun', height: 0.98 }),
  farmer: wears({ coat: 'smock', hat: 'straw', feet: 'boot', held: 'fork' }),
  monk: wears({ coat: 'habit', hair: 'tonsure', feet: 'sandal', held: 'clasp' }),
  youth: wears({ coat: 'hoodie', hair: 'tousled', feet: 'trainer', held: 'phone', height: 0.93, head: 1.05 }),
  'modern-man': wears({ coat: 'sweater', feet: 'trainer' }),
  'modern-woman': wears({ coat: 'jumper', hair: 'ponytail', feet: 'trainer', height: 0.96 }),
  // The beard keeps a long tunic from being taken for a dress.
  robed: wears({ coat: 'robe', beard: 'dark', feet: 'sandal' }),
  'roman-citizen': wears({ coat: 'toga', feet: 'sandal' }),
  knight: wears({ coat: 'surcoat', hat: 'helm', feet: 'boot', held: 'longsword', extras: ['heater'], height: 1.02 }),

  // About 1650 to 1800: the three-cornered hat, the wide-skirted coat and pale stockings say it from far off.
  'man-1700s': wears({ coat: 'skirted', hat: 'tricorn', hair: 'queue', feet: 'buckled' }),
  'woman-1700s': wears({
    coat: 'bodice',
    hat: 'mobcap',
    hair: 'bun',
    feet: 'buckled',
    extras: ['apron'],
    height: 0.96,
  }),
  'soldier-1700s': wears({
    coat: 'skirted',
    hat: 'tricorn',
    hair: 'queue',
    feet: 'buckled',
    held: 'musket',
    extras: ['crossbelts'],
  }),
  // The Middle Ages and on: a hood, a belted tunic and wrapped shins; a head cloth and a long plain gown.
  villager: wears({ coat: 'hooded', hat: 'hood', feet: 'shoe' }),
  'villager-woman': wears({ coat: 'kirtle', hat: 'headcloth', height: 0.95 }),
  'foot-soldier': wears({ coat: 'gambeson', hat: 'kettle', feet: 'boot', held: 'pike', extras: ['heater'] }),
  'soldier-1900s': wears({ coat: 'battledress', hat: 'steel', feet: 'boot', held: 'rifle', extras: ['webbing'] }),
  'modern-soldier': wears({ coat: 'battledress', hat: 'combat', feet: 'boot', held: 'carbine', extras: ['webbing'] }),

  'ancient-man': wears({ coat: 'tunic', feet: 'sandal' }),
  'ancient-elder': wears({ coat: 'toga', hair: 'silver', feet: 'sandal' }),
  'ancient-woman': wears({ coat: 'toga', hat: 'veil', feet: 'sandal', height: 0.95 }),
  'ancient-matron': wears({ coat: 'robe', hair: 'bun', feet: 'sandal', held: 'amphora', height: 0.95 }),
  'ancient-child': wears({ coat: 'tunic', feet: 'sandal', ...CHILD }),
  'village-child': wears({ coat: 'hooded', hat: 'hood', ...CHILD }),
  legionary: wears({ coat: 'armour', hat: 'galea', feet: 'sandal', held: 'spear', extras: ['scutum'] }),
  centurion: wears({ coat: 'armour', hat: 'crest', feet: 'sandal', held: 'spear', extras: ['scutum'] }),
  pikeman: wears({ coat: 'gambeson', hat: 'kettle', feet: 'boot', held: 'pike' }),
  footman: wears({ coat: 'gambeson', hat: 'kettle', feet: 'boot', held: 'pike', extras: ['heater'] }),
  'modern-walker': wears({ coat: 'tee', hat: 'ballcap', feet: 'trainer', extras: ['backpack'] }),
  'modern-shopper': wears({ coat: 'jumper', hair: 'long', feet: 'trainer', held: 'shopping', height: 0.96 }),
  'modern-filmer': wears({ coat: 'tee', hair: 'long', feet: 'trainer', held: 'filming' }),
  'modern-child': wears({ coat: 'hoodie', hair: 'tousled', feet: 'trainer', extras: ['backpack'], ...CHILD }),
};

export const wardrobeOf = (look: string): Wardrobe => (WARDROBES as Record<string, Wardrobe>)[look] ?? WARDROBES.man;
