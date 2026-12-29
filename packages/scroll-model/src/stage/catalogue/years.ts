import type { PersonLook } from './living.js';
import type { ThingName } from './things.js';

/** The years in which something can be met, as it is drawn. Without an end it still can; without a beginning it always could. */
export interface Years {
  readonly from?: number;
  readonly to?: number;
}

const ANCIENT: Years = { from: -4000, to: 600 };
const MIDDLE_AGES: Years = { from: 1000, to: 1600 };
/** Hoods, head cloths and belted tunics, and the foot soldier in his quilted coat. */
const VILLAGE: Years = { from: 600, to: 1650 };
/** Cocked hats, wide coat skirts and pale stockings. */
const COCKED_HATS: Years = { from: 1650, to: 1820 };
/** Brimmed hats, long skirts and caps: the clothes of the nineteenth century and a while after it. */
const OLD_DRESS: Years = { from: 1850, to: 1950 };
const TODAY: Years = { from: 1950 };
/** A tall shako with a plume, crossed white belts and a musket: the soldier of the line until the dress of the field turned plain. */
const SHAKOS: Years = { from: 1800, to: 1860 };
/** A low flat cap and a plain dark coat. They stay to the steel helmet, so that no year before it is without a soldier. */
const KEPIS: Years = { from: 1855, to: 1914 };
const STEEL_HELMETS: Years = { from: 1914, to: 1990 };

const PEOPLE: Partial<Record<PersonLook, Years>> = {
  man: { from: 1820, to: 1970 },
  woman: { from: 1830, to: 1960 },
  gentleman: { from: 1790, to: 1930 },
  // The bustle and the hat with a plume.
  lady: { from: 1865, to: 1915 },
  // The bonnet and the bell of a skirt before it.
  'lady-1800s': { from: 1815, to: 1865 },
  worker: OLD_DRESS,
  farmer: { from: 1700, to: 1950 },
  cook: { from: 1820 },
  boy: { from: 1830, to: 1970 },
  girl: { from: 1830, to: 1970 },
  'old-man': { from: 1750, to: 1950 },
  // A head scarf, a shawl and a long dress: old women wore them for centuries.
  'old-woman': { from: 1600, to: 1970 },
  traveller: { from: 1600, to: 1950 },
  sailor: { from: 1800, to: 1960 },
  soldier: SHAKOS,
  'soldier-1800s': KEPIS,
  officer: { from: 1760, to: 1870 },
  roman: ANCIENT,
  'roman-citizen': ANCIENT,
  robed: { from: -4000, to: 1600 },
  monk: { from: 500 },
  knight: MIDDLE_AGES,
  // With crown and robe. A later king wore a uniform or a coat.
  king: { from: -1000, to: 1840 },
  queen: { from: -1000, to: 1900 },
  keeper: { from: 1800, to: 1980 },
  scientist: { from: 1880 },
  youth: { from: 1960 },
  'modern-man': TODAY,
  'modern-woman': TODAY,
  'man-1700s': COCKED_HATS,
  'woman-1700s': { from: 1650, to: 1830 },
  'soldier-1700s': { from: 1650, to: 1800 },
  villager: VILLAGE,
  // A plain gown and a cloth over the head: the plain woman of antiquity too.
  'villager-woman': { to: 1650 },
  'foot-soldier': VILLAGE,
  'soldier-1900s': STEEL_HELMETS,
  'modern-soldier': { from: 1990 },
};

type YearsOf = Years | { readonly looks: Readonly<Record<string, Years>> };

/** Of what time a thing is, for all that is not of any time. The writer model is told, and the checker refuses the wrong century. */
const THING_YEARS: Partial<Record<ThingName, YearsOf>> = {
  person: { looks: PEOPLE },
  portrait: { looks: PEOPLE },
  crowd: {
    looks: {
      // A group of one kind of person is of that person's time.
      ...PEOPLE,
      people: OLD_DRESS,
      women: OLD_DRESS,
      workers: OLD_DRESS,
      soldiers: SHAKOS,
      'soldiers-1800s': KEPIS,
      sailors: { from: 1800, to: 1960 },
      'modern-people': TODAY,
      'ancient-people': { from: -4000, to: 1200 },
      'ancient-soldiers': ANCIENT,
      'medieval-soldiers': MIDDLE_AGES,
      'people-1700s': { from: 1650, to: 1850 },
      villagers: VILLAGE,
      'soldiers-1900s': STEEL_HELMETS,
    },
  },
  board: { looks: { wigs: { from: 1660, to: 1810 }, beards: { from: 1800, to: 1920 }, suits: { from: 1920 } } },
  rider: {
    looks: {
      // He wears the three-cornered hat.
      robber: { from: 1650, to: 1820 },
      soldier: SHAKOS,
      'soldier-1800s': KEPIS,
      messenger: { from: 1800, to: 1914 },
      king: { from: -1000, to: 1840 },
      'ancient-soldier': ANCIENT,
      knight: MIDDLE_AGES,
    },
  },
  house: { looks: { town: { from: 1650 }, timber: { from: 1850 }, modern: { from: 1930 } } },
  bank: { from: 1700 },
  mill: { from: 1770 },
  chimneys: { from: 1770 },
  palace: { looks: { parliament: { from: 1700 }, courthouse: { from: 1700 } } },
  tower: { looks: { radio: { from: 1910 }, office: { from: 1930 } } },
  lighthouse: { from: 1600 },
  shop: { from: 1700 },
  lift: { looks: { cage: { from: 1850, to: 1950 }, cabin: { from: 1930 } } },
  'neon-sign': { from: 1912 },
  bridge: { looks: { iron: { from: 1779 } } },
  town: { looks: { modern: { from: 1930 } } },
  coach: { from: 1600, to: 1920 },
  boat: {
    looks: {
      // A gaff sail and a foresail; before that a ship carried a square sail or a lateen.
      sail: { from: 1600 },
      'square-sail': { from: -1500, to: 1600 },
      steamer: { from: 1810, to: 1960 },
      barge: { from: 1780, to: 1970 },
      'container-ship': { from: 1960 },
      steamship: { from: 1860, to: 1970 },
      liner: { from: 1897, to: 1970 },
      galley: { from: -1500, to: 1750 },
      'man-of-war': { from: 1550, to: 1870 },
      warship: { from: 1880 },
      speedboat: { from: 1920 },
    },
  },
  train: { looks: { steam: { from: 1830, to: 1970 }, modern: { from: 1960 } } },
  car: { looks: { old: { from: 1886, to: 1945 }, modern: TODAY } },
  truck: TODAY,
  snowmobile: { from: 1935 },
  bicycle: { from: 1885 },
  plane: { looks: { old: { from: 1903, to: 1945 }, modern: { from: 1955 } } },
  balloon: { from: 1783 },
  rocket: { from: 1942 },
  satellite: { from: 1957 },
  clock: {
    looks: { 'alarm-clock': { from: 1870 }, 'grandfather-clock': { from: 1660 }, 'pocket-watch': { from: 1500 } },
  },
  // The oil lamp is drawn with a glass chimney, the street lamp as a gas lantern on an iron post.
  lamp: { looks: { oil: { from: 1780 }, electric: { from: 1880 }, street: { from: 1810 } } },
  paper: { looks: { ticket: { from: 1920 }, chart: { from: 1780 }, newspaper: { from: 1600 } } },
  pen: { looks: { quill: { from: 600, to: 1900 }, dip: { from: 1830, to: 1960 }, click: { from: 1945 } } },
  // The cap is a peaked sports cap, the helmet a hard hat of a building site.
  hat: { looks: { top: { from: 1790, to: 1960 }, cap: { from: 1860 }, helmet: { from: 1930 } } },
  // The rifle on its own has a bolt and a magazine.
  gun: { looks: { cannon: { from: 1350, to: 1900 }, rifle: { from: 1890 } } },
  spyglass: { from: 1608 },
  microscope: { from: 1650 },
  // A dial and a cradle, or a sheet of glass. The first stays until the second is there: many still had one at home.
  telephone: { looks: { old: { from: 1920, to: 2007 }, mobile: { from: 2007 } } },
  // A film camera held before the eye. The box and the bellows of the years before look otherwise.
  camera: { from: 1925 },
  radio: { from: 1920 },
  computer: { looks: { laptop: { from: 1990 }, old: { from: 1975, to: 2005 } } },
  screen: { from: 1990 },
  servers: { from: 1970 },
  robot: { from: 1950 },
  slot: { from: 1895 },
  cards: { from: 1400 },
  paperclip: { from: 1870 },
  stove: { looks: { camp: { from: 1890 }, iron: { from: 1740 } } },
  generator: { from: 1890 },
  'ballot-box': { from: 1850 },
  'snow-globe': { from: 1880 },
  'water-jet': { looks: { 'burst-pipe': { from: 1800 } } },
  'steam-engine': { looks: { mill: { from: 1785 }, pumping: { from: 1712, to: 1870 } } },
  'model-engine': { looks: { boiler: { from: 1800 }, beam: { from: 1712, to: 1850 } } },
  'sewing-machine': { from: 1850 },
  press: { from: 1440, to: 1900 },
  crane: { from: 1850 },
};

const isByLook = (years: YearsOf): years is { readonly looks: Readonly<Record<string, Years>> } => 'looks' in years;

/** Of what time a thing is in this look, or undefined when it is of any. */
export function yearsOf(name: ThingName, look: string | undefined): Years | undefined {
  const years = THING_YEARS[name];
  if (years === undefined || !isByLook(years)) return years;
  return look === undefined ? undefined : years.looks[look];
}

export const isOfYear = (years: Years | undefined, year: number): boolean =>
  years === undefined || (year >= (years.from ?? year) && year <= (years.to ?? year));

const yearInWords = (year: number): string => (year < 0 ? `${String(-year)} BC` : String(year));

/** "1600 to 1950", "after 1880". */
export function yearsInWords({ from, to }: Years): string {
  if (from === undefined) return to === undefined ? 'any time' : `before ${yearInWords(to)}`;
  return to === undefined ? `after ${yearInWords(from)}` : `${yearInWords(from)} to ${yearInWords(to)}`;
}
