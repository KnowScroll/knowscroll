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
  | 'gown'
  | 'habit'
  | 'royal';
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
  | 'sailor';
export type Hair = 'short' | 'bun' | 'long' | 'plaits' | 'tonsure' | 'bald' | 'tousled';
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
  | 'clasp';
export type Work = 'hammer' | 'scythe' | 'broom' | 'stir' | 'spade' | 'experiment';

export interface Wardrobe {
  readonly coat: Coat;
  readonly hat: Hat;
  readonly hair: Hair;
  readonly beard: 'none' | 'dark' | 'white';
  readonly feet: 'shoe' | 'boot' | 'sandal' | 'trainer';
  readonly held: Held;
  readonly work: Work;
  /** Small things that tell one look from another. */
  readonly extras: readonly ('apron' | 'glasses' | 'sword' | 'braces' | 'satchel' | 'mask' | 'shawl' | 'epaulettes')[];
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
  work: 'hammer',
  extras: [],
  height: 1,
  head: 1,
  stoop: 0,
};

const wears = (changes: Partial<Wardrobe>): Wardrobe => ({ ...GROWN, ...changes });
const CHILD = { height: 0.68, head: 1.22 };

export type PersonLook = (typeof PERSON_LOOKS)[number];

export const WARDROBES: Readonly<Record<PersonLook, Wardrobe>> = {
  man: wears({ hat: 'felt' }),
  woman: wears({ coat: 'dress', hair: 'bun', held: 'basket', work: 'broom', extras: ['apron'], height: 0.96 }),
  gentleman: wears({ coat: 'tails', hat: 'top', held: 'cane' }),
  lady: wears({ coat: 'bustle', hat: 'plumed', hair: 'bun', held: 'parasol', work: 'broom', height: 0.97 }),
  worker: wears({ coat: 'shirt', hat: 'cap', feet: 'boot', extras: ['braces'] }),
  cook: wears({ coat: 'shirt', hat: 'chef', held: 'ladle', work: 'stir', extras: ['apron'] }),
  boy: wears({ hat: 'cap', work: 'hammer', ...CHILD }),
  girl: wears({ coat: 'girl-dress', hair: 'plaits', work: 'broom', ...CHILD }),
  'old-man': wears({ coat: 'greatcoat', hair: 'bald', beard: 'white', held: 'stick', height: 0.95, stoop: 17 }),
  'old-woman': wears({
    coat: 'dress',
    hat: 'scarf',
    held: 'stick',
    work: 'broom',
    extras: ['shawl'],
    height: 0.9,
    stoop: 19,
  }),
  traveller: wears({ coat: 'cape', hat: 'wide', feet: 'boot', held: 'bundle' }),
  sailor: wears({ coat: 'sailor', hat: 'sailor', work: 'broom' }),
  soldier: wears({ coat: 'military', hat: 'shako', feet: 'boot', held: 'musket', work: 'spade' }),
  officer: wears({ coat: 'tails', hat: 'bicorne', feet: 'boot', extras: ['sword', 'epaulettes'] }),
  roman: wears({ coat: 'armour', hat: 'crest', feet: 'sandal', held: 'spear', work: 'spade' }),
  keeper: wears({
    coat: 'greatcoat',
    hat: 'souwester',
    beard: 'dark',
    feet: 'boot',
    held: 'lantern',
    work: 'broom',
  }),
  scientist: wears({ coat: 'labcoat', hair: 'tousled', held: 'flask', work: 'experiment', extras: ['glasses'] }),
  king: wears({ coat: 'royal', hat: 'crown', hair: 'long', beard: 'dark', held: 'sceptre' }),
  queen: wears({ coat: 'gown', hat: 'diadem', hair: 'bun', work: 'broom', height: 0.98 }),
  farmer: wears({ coat: 'smock', hat: 'straw', feet: 'boot', held: 'fork', work: 'scythe' }),
  monk: wears({ coat: 'habit', hair: 'tonsure', feet: 'sandal', held: 'clasp', work: 'broom' }),
  youth: wears({ coat: 'hoodie', hair: 'tousled', feet: 'trainer', held: 'phone', height: 0.93, head: 1.05 }),
};

export const wardrobeOf = (look: string): Wardrobe => (WARDROBES as Record<string, Wardrobe>)[look] ?? WARDROBES.man;
